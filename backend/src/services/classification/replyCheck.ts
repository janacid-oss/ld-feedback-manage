import { Training } from "@prisma/client";
import { prisma } from "../../db/prisma";
import { listNewMessagesInThread } from "../../integrations/gmail/gmailClient";
import { classifyAndApply } from "./applyClassification";

/**
 * Finds new inbound messages in each pending/delayed participant's most
 * recent reminder thread and runs them through classification. A participant
 * with no reminders sent yet has no thread to check, so is skipped.
 */
export async function checkRepliesForTraining(training: Training): Promise<number> {
  const sinceMs = training.lastGmailPollAt?.getTime() ?? 0;
  const now = new Date();

  const participants = await prisma.participant.findMany({
    where: { trainingId: training.id, status: { in: ["PENDING", "DELAYED"] } },
    include: { reminders: { orderBy: { sentAt: "desc" }, take: 1 } },
  });

  let classified = 0;
  for (const participant of participants) {
    const lastReminder = participant.reminders[0];
    if (!lastReminder) continue;

    const inboundMessages = await listNewMessagesInThread(lastReminder.gmailThreadId, sinceMs);
    for (const inbound of inboundMessages) {
      if (inbound.fromEmail.toLowerCase() !== participant.email.toLowerCase()) continue;

      const reply = await prisma.emailReply.upsert({
        where: { gmailMessageId: inbound.gmailMessageId },
        create: {
          trainingId: training.id,
          participantId: participant.id,
          gmailMessageId: inbound.gmailMessageId,
          gmailThreadId: lastReminder.gmailThreadId,
          fromEmail: inbound.fromEmail,
          receivedAt: inbound.receivedAt,
          rawBodyText: inbound.bodyText,
        },
        update: {},
      });
      if (reply.processedAt) continue;

      await classifyAndApply(reply, participant, training);
      classified++;
    }
  }

  await prisma.training.update({ where: { id: training.id }, data: { lastGmailPollAt: now } });
  return classified;
}
