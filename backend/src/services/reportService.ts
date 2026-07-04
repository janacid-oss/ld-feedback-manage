import { ParticipantStatus } from "@prisma/client";
import { prisma } from "../db/prisma";
import { uploadFile } from "../integrations/drive/driveClient";
import { getLatestSnapshot } from "./analytics/analyticsService";
import { AppError, NotFoundError } from "./errors";

export type ReportType = "PARTICIPANT_STATUS" | "PENDING" | "COMPLETED" | "REMINDER_HISTORY" | "AI_INSIGHTS";

function toCsv(rows: (string | number)[][]): string {
  return rows
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
    .join("\r\n");
}

async function participantSection(trainingId: string, statusFilter?: ParticipantStatus[]) {
  const participants = await prisma.participant.findMany({
    where: { trainingId, ...(statusFilter && { status: { in: statusFilter } }) },
    orderBy: { name: "asc" },
  });
  const header = ["Name", "Email", "Department", "Status", "Submitted At", "Reminder Count", "Last Reminder"];
  const rows = participants.map((p) => [
    p.name,
    p.email,
    p.department ?? "",
    p.status,
    p.submittedAt?.toISOString() ?? "",
    p.reminderCount,
    p.lastReminderAt?.toISOString() ?? "",
  ]);
  return [header, ...rows];
}

async function reminderHistorySection(trainingId: string) {
  const reminders = await prisma.reminder.findMany({
    where: { trainingId },
    include: { participant: true },
    orderBy: { sentAt: "desc" },
  });
  const header = ["Sent At", "Participant", "Email", "Subject"];
  const rows = reminders.map((r) => [r.sentAt.toISOString(), r.participant.name, r.participant.email, r.subject]);
  return [header, ...rows];
}

async function aiInsightsSection(trainingId: string) {
  const snapshot = await getLatestSnapshot(trainingId);
  return [
    ["Metric", "Value"],
    ["Completion %", snapshot.completionPercentage],
    ["Avg Submission Hours", snapshot.avgSubmissionHours ?? ""],
    ["Reminders Sent", snapshot.remindersSent],
    ["Summary", snapshot.summaryText],
    ["Suggestions", snapshot.suggestionsText],
  ];
}

export async function generateReport(params: {
  trainingId: string;
  types: ReportType[];
  format: "csv" | "pdf";
  saveToDrive: boolean;
}) {
  if (params.format === "pdf") {
    throw new AppError(501, "NOT_IMPLEMENTED", "PDF export isn't available yet — use CSV.");
  }

  const training = await prisma.training.findFirst({ where: { id: params.trainingId, deletedAt: null } });
  if (!training) throw new NotFoundError("Training not found");

  async function sectionFor(type: ReportType): Promise<{ title: string; rows: (string | number)[][] }> {
    switch (type) {
      case "PARTICIPANT_STATUS":
        return { title: "Participant Status", rows: await participantSection(params.trainingId) };
      case "PENDING":
        return { title: "Pending Participants", rows: await participantSection(params.trainingId, ["PENDING", "DELAYED"]) };
      case "COMPLETED":
        return { title: "Completed Participants", rows: await participantSection(params.trainingId, ["COMPLETED"]) };
      case "REMINDER_HISTORY":
        return { title: "Reminder History", rows: await reminderHistorySection(params.trainingId) };
      case "AI_INSIGHTS":
        return { title: "AI Insights", rows: await aiInsightsSection(params.trainingId) };
      default:
        throw new AppError(400, "VALIDATION_ERROR", `Unknown report type: ${type}`);
    }
  }

  const sections: string[] = [];
  for (const type of params.types) {
    const { title, rows } = await sectionFor(type);
    sections.push(`# ${title}\r\n${toCsv(rows)}`);
  }

  const csvContent = sections.join("\r\n\r\n");
  const filename = `${training.name.replace(/[^\w.-]+/g, "_")}-report-${Date.now()}.csv`;

  // Every generated report is stored in Drive (not just when saveToDrive is
  // set) since Cloud Run has no local disk to hold a downloadable file
  // between requests — Drive is the durable store either way. `saveToDrive`
  // only controls whether the Drive "view" link is surfaced to the admin.
  const uploaded = await uploadFile(filename, "text/csv", Buffer.from(csvContent, "utf-8"));

  return {
    downloadUrl: uploaded.webContentLink,
    driveUrl: params.saveToDrive ? uploaded.webViewLink : null,
  };
}
