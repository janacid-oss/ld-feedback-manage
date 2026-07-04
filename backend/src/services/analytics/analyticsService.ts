import { prisma } from "../../db/prisma";
import { generateAnalyticsSummary } from "../../integrations/claude/claudeClient";
import { NotFoundError } from "../errors";

async function computeStats(trainingId: string) {
  const training = await prisma.training.findFirst({ where: { id: trainingId, deletedAt: null } });
  if (!training) throw new NotFoundError("Training not found");

  const [total, byStatus, remindersSent, completedParticipants] = await Promise.all([
    prisma.participant.count({ where: { trainingId } }),
    prisma.participant.groupBy({ by: ["status"], where: { trainingId }, _count: true }),
    prisma.reminder.count({ where: { trainingId } }),
    prisma.participant.findMany({ where: { trainingId, status: "COMPLETED", submittedAt: { not: null } } }),
  ]);

  const completedCount = byStatus.find((s) => s.status === "COMPLETED")?._count ?? 0;
  const completionPercentage = total > 0 ? Math.round((completedCount / total) * 1000) / 10 : 0;

  const submissionHours = completedParticipants
    .filter((p) => p.submittedAt)
    .map((p) => (p.submittedAt!.getTime() - training.reminderStartAt.getTime()) / 3_600_000)
    .filter((h) => h >= 0);
  const avgSubmissionHours = submissionHours.length
    ? Math.round((submissionHours.reduce((a, b) => a + b, 0) / submissionHours.length) * 10) / 10
    : null;

  return { training, total, byStatus, remindersSent, completionPercentage, avgSubmissionHours };
}

export async function getLatestSnapshot(trainingId: string) {
  const snapshot = await prisma.analyticsSnapshot.findFirst({
    where: { trainingId },
    orderBy: { generatedAt: "desc" },
  });
  if (!snapshot) return refreshSnapshot(trainingId);
  return snapshot;
}

export async function refreshSnapshot(trainingId: string) {
  const stats = await computeStats(trainingId);
  const recentReplies = await prisma.emailReply.findMany({
    where: { trainingId },
    orderBy: { receivedAt: "desc" },
    take: 20,
    select: { rawBodyText: true },
  });

  const { summaryText, suggestionsText } = await generateAnalyticsSummary({
    trainingName: stats.training.name,
    totalParticipants: stats.total,
    completionPercentage: stats.completionPercentage,
    avgSubmissionHours: stats.avgSubmissionHours,
    remindersSent: stats.remindersSent,
    statusBreakdown: Object.fromEntries(stats.byStatus.map((s) => [s.status, s._count])),
    sampleReplies: recentReplies.map((r) => r.rawBodyText).slice(0, 20),
  });

  return prisma.analyticsSnapshot.create({
    data: {
      trainingId,
      completionPercentage: stats.completionPercentage,
      avgSubmissionHours: stats.avgSubmissionHours,
      remindersSent: stats.remindersSent,
      summaryText,
      suggestionsText,
      rawModelOutput: { summaryText, suggestionsText },
    },
  });
}
