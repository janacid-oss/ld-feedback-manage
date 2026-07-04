import { Prisma, ParticipantStatus } from "@prisma/client";
import { prisma } from "../db/prisma";
import { sendEmail } from "../integrations/gmail/gmailClient";
import { renderReminder, addFrequency } from "./reminder-engine/templateRenderer";
import { NotFoundError } from "./errors";
import { logAction } from "./auditLog";

export interface ParticipantListFilters {
  status?: ParticipantStatus;
  search?: string;
  department?: string;
  page: number;
  pageSize: number;
}

export async function listParticipants(trainingId: string, filters: ParticipantListFilters) {
  const where: Prisma.ParticipantWhereInput = {
    trainingId,
    ...(filters.status && { status: filters.status }),
    ...(filters.department && { department: filters.department }),
    ...(filters.search && {
      OR: [
        { name: { contains: filters.search, mode: "insensitive" } },
        { email: { contains: filters.search, mode: "insensitive" } },
      ],
    }),
  };
  const [items, total] = await Promise.all([
    prisma.participant.findMany({
      where,
      orderBy: { name: "asc" },
      skip: (filters.page - 1) * filters.pageSize,
      take: filters.pageSize,
    }),
    prisma.participant.count({ where }),
  ]);
  return { items, total };
}

export async function updateParticipant(
  trainingId: string,
  participantId: string,
  patch: { status?: ParticipantStatus; statusReason?: string | null; nextReminderAt?: Date | null },
  userId: string
) {
  const participant = await prisma.participant.findFirst({ where: { id: participantId, trainingId } });
  if (!participant) throw new NotFoundError("Participant not found");

  const updated = await prisma.participant.update({
    where: { id: participantId },
    data: {
      ...(patch.status && { status: patch.status }),
      ...(patch.statusReason !== undefined && { statusReason: patch.statusReason }),
      ...(patch.nextReminderAt !== undefined && { nextReminderAt: patch.nextReminderAt }),
    },
  });
  await logAction({
    userId,
    trainingId,
    participantId,
    action: "participant.manual_update",
    detail: { from: participant.status, to: updated.status, patch },
  });
  return updated;
}

export async function extendParticipantDeadline(participantId: string, days: number, userId?: string) {
  const participant = await prisma.participant.findFirstOrThrow({ where: { id: participantId } });
  const base = participant.nextReminderAt ?? new Date();
  const nextReminderAt = new Date(base.getTime() + days * 86_400_000);
  const updated = await prisma.participant.update({ where: { id: participantId }, data: { nextReminderAt } });
  await logAction({
    userId,
    trainingId: participant.trainingId,
    participantId,
    action: "participant.deadline_extended",
    detail: { days, nextReminderAt },
  });
  return updated;
}

export async function sendReminderNow(trainingId: string, participantId: string, userId: string) {
  const [training, participant] = await Promise.all([
    prisma.training.findFirstOrThrow({ where: { id: trainingId } }),
    prisma.participant.findFirstOrThrow({ where: { id: participantId, trainingId } }),
  ]);

  const { subject, body } = renderReminder(training, participant);
  const sent = await sendEmail({ to: participant.email, subject, body });
  const now = new Date();
  const nextReminderAt = addFrequency(now, training.reminderFrequencyValue, training.reminderFrequencyUnit);

  const [reminder] = await prisma.$transaction([
    prisma.reminder.create({
      data: {
        trainingId,
        participantId,
        sentAt: now,
        subject,
        bodySnapshot: body,
        gmailMessageId: sent.gmailMessageId,
        gmailThreadId: sent.gmailThreadId,
      },
    }),
    prisma.participant.update({
      where: { id: participantId },
      data: { reminderCount: { increment: 1 }, lastReminderAt: now, nextReminderAt },
    }),
  ]);
  await logAction({ userId, trainingId, participantId, action: "reminder.sent_manually" });
  return reminder;
}
