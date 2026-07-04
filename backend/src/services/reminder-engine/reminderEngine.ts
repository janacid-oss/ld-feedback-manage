import { Training } from "@prisma/client";
import { prisma } from "../../db/prisma";
import { readFormResponses } from "../../integrations/google-sheets/sheetsClient";
import { sendEmail } from "../../integrations/gmail/gmailClient";
import { logAction } from "../auditLog";
import { addFrequency, renderReminder } from "./templateRenderer";

export interface TickResult {
  markedCompleted: number;
  remindersSent: number;
}

/**
 * One training's worth of work for a scheduler tick: diff the response sheet
 * against pending/delayed participants, then send any reminders that are due.
 * `nextReminderAt === null` means "on hold" — paused by a stop condition or
 * an explicit admin/assistant pause (docs/06-api-design.md's assistant tools) —
 * so the due-check simply skips it rather than needing a separate paused flag.
 */
export async function runTickForTraining(training: Training): Promise<TickResult> {
  const now = new Date();
  let markedCompleted = 0;
  let remindersSent = 0;

  const responses = await readFormResponses(training.responseSheetId, training.emailColumnHeader);

  const active = await prisma.participant.findMany({
    where: { trainingId: training.id, status: { in: ["PENDING", "DELAYED"] } },
  });

  for (const participant of active) {
    const submittedAt = responses.get(participant.email.toLowerCase());
    if (submittedAt) {
      await prisma.participant.update({
        where: { id: participant.id },
        data: { status: "COMPLETED", submittedAt, nextReminderAt: null },
      });
      await logAction({
        trainingId: training.id,
        participantId: participant.id,
        action: "participant.completed",
        detail: { source: "sheet_poll" },
      });
      markedCompleted++;
    }
  }

  const stillDue = await prisma.participant.findMany({
    where: { trainingId: training.id, status: { in: ["PENDING", "DELAYED"] }, nextReminderAt: { not: null } },
  });

  for (const participant of stillDue) {
    const stopByCount = training.maxReminderCount != null && participant.reminderCount >= training.maxReminderCount;
    const stopByDate = training.reminderEndAt != null && now >= training.reminderEndAt;
    if (stopByCount || stopByDate) {
      await prisma.participant.update({ where: { id: participant.id }, data: { nextReminderAt: null } });
      continue;
    }

    if (!participant.nextReminderAt || now < participant.nextReminderAt) continue;

    const { subject, body } = renderReminder(training, participant);
    const sent = await sendEmail({ to: participant.email, subject, body });
    const nextReminderAt = addFrequency(now, training.reminderFrequencyValue, training.reminderFrequencyUnit);

    await prisma.$transaction([
      prisma.reminder.create({
        data: {
          trainingId: training.id,
          participantId: participant.id,
          sentAt: now,
          subject,
          bodySnapshot: body,
          gmailMessageId: sent.gmailMessageId,
          gmailThreadId: sent.gmailThreadId,
        },
      }),
      prisma.participant.update({
        where: { id: participant.id },
        data: { reminderCount: { increment: 1 }, lastReminderAt: now, nextReminderAt },
      }),
    ]);
    remindersSent++;
  }

  await prisma.training.update({ where: { id: training.id }, data: { lastSheetPollAt: now } });
  return { markedCompleted, remindersSent };
}
