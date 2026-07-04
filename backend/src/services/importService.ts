import * as XLSX from "xlsx";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { prisma } from "../db/prisma";
import { ValidationFailedError } from "./errors";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const IMPORT_TOKEN_TTL = "20m";

export interface ParsedRow {
  rowNumber: number;
  name: string;
  email: string;
  department: string | null;
  valid: boolean;
  issue: string | null;
}

interface ImportTokenPayload {
  rows: { name: string; email: string; department: string | null }[];
}

function findColumn(header: string[], pattern: RegExp): number {
  return header.findIndex((h) => pattern.test(h));
}

export function parseParticipantFile(buffer: Buffer): { rows: ParsedRow[]; importToken: string; validCount: number; invalidCount: number } {
  const workbook = XLSX.read(buffer, { type: "buffer" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const raw: unknown[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
  if (raw.length === 0) throw new ValidationFailedError("File is empty");

  const header = raw[0].map((h) => String(h).trim().toLowerCase());
  const nameIdx = findColumn(header, /name/);
  const emailIdx = findColumn(header, /email/);
  const deptIdx = findColumn(header, /dept|department/);
  if (emailIdx === -1) throw new ValidationFailedError('No "Email" column found in the uploaded file');

  const rows: ParsedRow[] = [];
  const validRows: ImportTokenPayload["rows"] = [];

  raw.slice(1).forEach((cells, i) => {
    const email = String(cells[emailIdx] ?? "").trim().toLowerCase();
    const name = nameIdx >= 0 ? String(cells[nameIdx] ?? "").trim() : "";
    const department = deptIdx >= 0 ? String(cells[deptIdx] ?? "").trim() || null : null;
    if (!email && !name) return; // skip fully blank rows

    const valid = EMAIL_RE.test(email);
    rows.push({
      rowNumber: i + 2,
      name: name || email,
      email,
      department,
      valid,
      issue: valid ? null : "malformed email",
    });
    if (valid) validRows.push({ name: name || email, email, department });
  });

  const importToken = jwt.sign({ rows: validRows } satisfies ImportTokenPayload, env.sessionSecret, {
    expiresIn: IMPORT_TOKEN_TTL,
  });

  return {
    rows,
    importToken,
    validCount: validRows.length,
    invalidCount: rows.length - validRows.length,
  };
}

export async function commitImport(trainingId: string, importToken: string): Promise<number> {
  let payload: ImportTokenPayload;
  try {
    payload = jwt.verify(importToken, env.sessionSecret) as ImportTokenPayload;
  } catch {
    throw new ValidationFailedError("Import token is invalid or expired — please re-upload the file");
  }
  if (payload.rows.length === 0) throw new ValidationFailedError("No valid participant rows to import");

  const training = await prisma.training.findFirstOrThrow({ where: { id: trainingId } });

  // nextReminderAt starts as the training's reminder-start time — the tick
  // engine treats a null nextReminderAt as "on hold" (see reminderEngine.ts),
  // so a fresh import must NOT default to null.
  const created = await prisma.participant.createMany({
    data: payload.rows.map((r) => ({
      trainingId,
      name: r.name,
      email: r.email,
      department: r.department,
      status: "PENDING",
      nextReminderAt: training.reminderStartAt,
    })),
    skipDuplicates: true,
  });
  return created.count;
}
