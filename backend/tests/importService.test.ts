import { describe, expect, it } from "vitest";
import jwt from "jsonwebtoken";
import { parseParticipantFile } from "../src/services/importService";

function csvBuffer(csv: string): Buffer {
  return Buffer.from(csv, "utf-8");
}

describe("parseParticipantFile", () => {
  it("parses valid rows and flags malformed emails without dropping them", () => {
    const csv = ["Name,Email,Department", "Aditi Rao,aditi.rao@co.com,Sales", "Ben Chu,not-an-email,Ops", "Cara Lin,cara.lin@co.com,HR"].join(
      "\n"
    );
    const result = parseParticipantFile(csvBuffer(csv));

    expect(result.validCount).toBe(2);
    expect(result.invalidCount).toBe(1);
    expect(result.rows).toHaveLength(3);
    expect(result.rows.find((r) => r.email === "not-an-email")?.valid).toBe(false);
    expect(result.rows.find((r) => r.email === "not-an-email")?.issue).toBe("malformed email");
  });

  it("is case-insensitive and order-independent about column headers", () => {
    const csv = ["EMAIL,department,name", "x@co.com,Eng,Dev Patel"].join("\n");
    const result = parseParticipantFile(csvBuffer(csv));
    expect(result.rows[0]).toMatchObject({ name: "Dev Patel", email: "x@co.com", department: "Eng", valid: true });
  });

  it("falls back to using the email as the name when no name column exists", () => {
    const csv = ["Email", "solo@co.com"].join("\n");
    const result = parseParticipantFile(csvBuffer(csv));
    expect(result.rows[0].name).toBe("solo@co.com");
  });

  it("throws if there's no email column at all", () => {
    const csv = ["Name,Department", "Someone,Sales"].join("\n");
    expect(() => parseParticipantFile(csvBuffer(csv))).toThrow(/email/i);
  });

  it("returns an importToken that round-trips the valid rows via JWT", () => {
    const csv = ["Name,Email", "Aditi Rao,aditi.rao@co.com"].join("\n");
    const result = parseParticipantFile(csvBuffer(csv));
    const decoded = jwt.verify(result.importToken, process.env.SESSION_SECRET!) as { rows: { email: string }[] };
    expect(decoded.rows).toEqual([{ name: "Aditi Rao", email: "aditi.rao@co.com", department: null }]);
  });
});
