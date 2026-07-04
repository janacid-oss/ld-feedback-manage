import { Prisma, Training } from "@prisma/client";
import { prisma } from "../db/prisma";
import { extractSpreadsheetId } from "../integrations/google-sheets/sheetsClient";
import { commitImport } from "./importService";
import { NotFoundError, ValidationFailedError } from "./errors";
import { logAction } from "./auditLog";

export interface TrainingListFilters {
  status?: string;
  search?: string;
  page: number;
  pageSize: number;
}

async function withComputedStats(trainings: Training[]) {
  if (trainings.length === 0) return [];
  const ids = trainings.map((t) => t.id);

  const [statusCounts, reminderCounts] = await Promise.all([
    prisma.participant.groupBy({ by: ["trainingId", "status"], where: { trainingId: { in: ids } }, _count: true }),
    prisma.reminder.groupBy({ by: ["trainingId"], where: { trainingId: { in: ids } }, _count: true }),
  ]);

  return trainings.map((t) => {
    const counts = statusCounts.filter((c) => c.trainingId === t.id);
    const participantCount = counts.reduce((sum, c) => sum + c._count, 0);
    const completedCount = counts.find((c) => c.status === "COMPLETED")?._count ?? 0;
    const pendingCount = counts.filter((c) => c.status === "PENDING" || c.status === "DELAYED").reduce((s, c) => s + c._count, 0);
    const reminderCount = reminderCounts.find((r) => r.trainingId === t.id)?._count ?? 0;
    return {
      ...t,
      participantCount,
      completedCount,
      pendingCount,
      reminderCount,
      completionPercentage: participantCount > 0 ? Math.round((completedCount / participantCount) * 1000) / 10 : 0,
    };
  });
}

export async function listTrainings(filters: TrainingListFilters) {
  const where: Prisma.TrainingWhereInput = {
    deletedAt: null,
    ...(filters.status ? { status: filters.status as Training["status"] } : {}),
    ...(filters.search ? { name: { contains: filters.search, mode: "insensitive" } } : {}),
  };
  const [trainings, total] = await Promise.all([
    prisma.training.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (filters.page - 1) * filters.pageSize,
      take: filters.pageSize,
    }),
    prisma.training.count({ where }),
  ]);
  return { items: await withComputedStats(trainings), total };
}

export async function getTrainingDetail(trainingId: string) {
  const training = await prisma.training.findFirst({
    where: { id: trainingId, deletedAt: null },
    include: { createdBy: true },
  });
  if (!training) throw new NotFoundError("Training not found");
  const [withStats] = await withComputedStats([training]);
  return { ...withStats, createdBy: training.createdBy };
}

function assertStopConditionPresent(input: { reminderEndAt?: Date | null; maxReminderCount?: number | null }) {
  if (!input.reminderEndAt && input.maxReminderCount == null) {
    throw new ValidationFailedError("Set a reminder end date or a maximum reminder count");
  }
}

export interface CreateTrainingInput {
  name: string;
  trainingDate: Date;
  feedbackFormUrl: string;
  responseSheetUrl: string;
  emailColumnHeader?: string;
  reminderStartAt: Date;
  reminderFrequencyValue: number;
  reminderFrequencyUnit: "HOURS" | "DAYS";
  reminderEndAt?: Date | null;
  maxReminderCount?: number | null;
  emailTemplateSubject: string;
  emailTemplateBody: string;
  importToken?: string;
  action: "draft" | "start";
  createdById: string;
}

export async function createTraining(input: CreateTrainingInput) {
  assertStopConditionPresent(input);

  const training = await prisma.training.create({
    data: {
      name: input.name,
      trainingDate: input.trainingDate,
      feedbackFormUrl: input.feedbackFormUrl,
      responseSheetUrl: input.responseSheetUrl,
      responseSheetId: extractSpreadsheetId(input.responseSheetUrl),
      emailColumnHeader: input.emailColumnHeader ?? "Email Address",
      reminderStartAt: input.reminderStartAt,
      reminderFrequencyValue: input.reminderFrequencyValue,
      reminderFrequencyUnit: input.reminderFrequencyUnit,
      reminderEndAt: input.reminderEndAt ?? null,
      maxReminderCount: input.maxReminderCount ?? null,
      emailTemplateSubject: input.emailTemplateSubject,
      emailTemplateBody: input.emailTemplateBody,
      createdById: input.createdById,
      status: "DRAFT",
    },
  });

  if (input.importToken) {
    await commitImport(training.id, input.importToken);
  }

  if (input.action === "start") {
    return activateTraining(training.id);
  }
  await logAction({ userId: input.createdById, trainingId: training.id, action: "training.created" });
  return getTrainingDetail(training.id);
}

export async function updateTraining(trainingId: string, patch: Partial<CreateTrainingInput>, userId: string) {
  const training = await prisma.training.findFirst({ where: { id: trainingId, deletedAt: null } });
  if (!training) throw new NotFoundError("Training not found");

  await prisma.training.update({
    where: { id: trainingId },
    data: {
      ...(patch.reminderStartAt && { reminderStartAt: patch.reminderStartAt }),
      ...(patch.reminderFrequencyValue != null && { reminderFrequencyValue: patch.reminderFrequencyValue }),
      ...(patch.reminderFrequencyUnit && { reminderFrequencyUnit: patch.reminderFrequencyUnit }),
      ...(patch.reminderEndAt !== undefined && { reminderEndAt: patch.reminderEndAt }),
      ...(patch.maxReminderCount !== undefined && { maxReminderCount: patch.maxReminderCount }),
      ...(patch.emailTemplateSubject && { emailTemplateSubject: patch.emailTemplateSubject }),
      ...(patch.emailTemplateBody && { emailTemplateBody: patch.emailTemplateBody }),
    },
  });
  await logAction({ userId, trainingId, action: "training.updated", detail: patch as Record<string, unknown> });
  return getTrainingDetail(trainingId);
}

export async function activateTraining(trainingId: string) {
  const training = await prisma.training.findFirst({ where: { id: trainingId, deletedAt: null } });
  if (!training) throw new NotFoundError("Training not found");
  assertStopConditionPresent(training);

  const participantCount = await prisma.participant.count({ where: { trainingId } });
  if (participantCount === 0) throw new ValidationFailedError("Import at least one participant before starting");

  await prisma.training.update({ where: { id: trainingId }, data: { status: "RUNNING" } });
  await logAction({ trainingId, action: "training.started" });
  return getTrainingDetail(trainingId);
}

async function transition(trainingId: string, from: Training["status"][], to: Training["status"], action: string, userId?: string) {
  const training = await prisma.training.findFirst({ where: { id: trainingId, deletedAt: null } });
  if (!training) throw new NotFoundError("Training not found");
  if (!from.includes(training.status)) {
    throw new ValidationFailedError(`Cannot ${action} a training in status ${training.status}`);
  }
  await prisma.training.update({ where: { id: trainingId }, data: { status: to } });
  await logAction({ userId, trainingId, action: `training.${action}` });
  return getTrainingDetail(trainingId);
}

export const pauseTraining = (id: string, userId?: string) => transition(id, ["RUNNING"], "PAUSED", "paused", userId);
export const resumeTraining = (id: string, userId?: string) => transition(id, ["PAUSED"], "RUNNING", "resumed", userId);
export const stopTraining = (id: string, userId?: string) =>
  transition(id, ["RUNNING", "PAUSED"], "COMPLETED", "stopped", userId);

export async function extendTrainingDeadline(trainingId: string, days: number, userId?: string) {
  const training = await prisma.training.findFirst({ where: { id: trainingId, deletedAt: null } });
  if (!training) throw new NotFoundError("Training not found");
  const base = training.reminderEndAt ?? new Date();
  const reminderEndAt = new Date(base.getTime() + days * 86_400_000);
  await prisma.training.update({ where: { id: trainingId }, data: { reminderEndAt } });
  await logAction({ userId, trainingId, action: "training.deadline_extended", detail: { days, reminderEndAt } });
  return getTrainingDetail(trainingId);
}

export async function deleteTraining(trainingId: string, userId: string) {
  const training = await prisma.training.findFirst({ where: { id: trainingId, deletedAt: null } });
  if (!training) throw new NotFoundError("Training not found");
  await prisma.training.update({ where: { id: trainingId }, data: { deletedAt: new Date() } });
  await logAction({ userId, trainingId, action: "training.deleted" });
}
