import { google } from "googleapis";
import { getServiceAccountAuth } from "../google-auth/serviceAccountAuth";

const SCOPES = ["https://www.googleapis.com/auth/spreadsheets.readonly"];

export function extractSpreadsheetId(url: string): string {
  const match = url.match(/\/d\/([a-zA-Z0-9-_]+)/);
  if (!match) throw new Error(`Could not parse a spreadsheet ID out of: ${url}`);
  return match[1];
}

function getClient() {
  const auth = getServiceAccountAuth(SCOPES);
  return google.sheets({ version: "v4", auth });
}

/**
 * Reads every response row and returns email -> submission timestamp.
 * Google Forms always prepends a "Timestamp" column, which is what we use
 * as the submission time; emailColumnHeader is matched case-insensitively
 * against the header row, with a fallback to any header containing "email".
 */
export async function readFormResponses(
  spreadsheetId: string,
  emailColumnHeader: string
): Promise<Map<string, Date>> {
  const sheets = getClient();
  const { data } = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: "A1:ZZ100000",
  });
  const rows = data.values ?? [];
  if (rows.length === 0) return new Map();

  const header = rows[0].map((h) => String(h ?? "").trim().toLowerCase());
  const timestampIdx = header.indexOf("timestamp");
  let emailIdx = header.indexOf(emailColumnHeader.trim().toLowerCase());
  if (emailIdx === -1) emailIdx = header.findIndex((h) => h.includes("email"));
  if (emailIdx === -1) {
    throw new Error(`No column matching "${emailColumnHeader}" (or containing "email") found in the response sheet header`);
  }

  const result = new Map<string, Date>();
  for (const row of rows.slice(1)) {
    const email = String(row[emailIdx] ?? "").trim().toLowerCase();
    if (!email) continue;
    const submittedAt = timestampIdx >= 0 && row[timestampIdx] ? new Date(row[timestampIdx]) : new Date();
    // Keep the earliest submission if a participant appears more than once.
    const existing = result.get(email);
    if (!existing || submittedAt < existing) result.set(email, submittedAt);
  }
  return result;
}
