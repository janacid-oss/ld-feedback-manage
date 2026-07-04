import { EmailReply, Participant, Training } from "@prisma/client";
import { prisma } from "../../db/prisma";
import { classifyReply } from "../../integrations/claude/claudeClient";
import { readFormResponses } from "../../integrations/google-sheets/sheetsClient";
import { sendEmail } from "../../integrations/gmail/gmailClient";
import { env } from "../../config/env";
import { addFrequency } from "../reminder-engine/templateRenderer";
import { logAction } from "../auditLog";
import { shouldNeedReview } from "./confidenceGate";

/**
 * Classifies one captured reply and applies its effect, per
 * docs/03-user-flow.md §6. Low-confidence or UNCLEAR results are stored but
 * never auto-applied — they surface in the "Needs Review" queue instead.
 */
export async function classifyAndApply(reply: EmailReply, participant: Participant, training: Training): Promise<void> {
  const now = new Date();
  const result = await classifyReply({
    replyText: reply.rawBodyText,
    participantName: participant.name,
    trainingName: training.name,
    now,
  });

  const needsReview = shouldNeedReview(result.category, result.confidence, env.aiConfidenceThreshold);
  let actionTaken: string | null = null;

  if (!needsReview) {
    switch (result.category) {
      case "DELAYED": {
        const nextReminderAt = result.extractedDate ?? addFrequency(now, 1, "DAYS");
        await prisma.participant.update({
          where: { id: participant.id },
          data: { status: "DELAYED", nextReminderAt },
        });
        actionTaken = `Marked Delayed, next reminder set to ${nextReminderAt.toISOString().slice(0, 10)}`;
        break;
      }
      case "EXCLUDED":
        await prisma.participant.update({
          where: { id: participant.id },
          data: { status: "EXCLUDED", nextReminderAt: null, statusReason: "Reported not part of this training" },
        });
        actionTaken = "Marked Excluded, reminders stopped";
        break;
      case "OPTED_OUT":
        await prisma.participant.update({
          where: { id: participant.id },
          data: { status: "OPTED_OUT", nextReminderAt: null, statusReason: "Asked to stop reminders" },
        });
        actionTaken = "Marked Opted Out, reminders stopped";
        break;
      case "CLAIMS_COMPLETED": {
        const responses = await readFormResponses(training.responseSheetId, training.emailColumnHeader);
        const submittedAt = responses.get(participant.email.toLowerCase());
        if (submittedAt) {
          await prisma.participant.update({
            where: { id: participant.id },
            data: { status: "COMPLETED", submittedAt, nextReminderAt: null },
          });
          actionTaken = "Verified against response sheet, marked Completed";
        } else {
          await sendEmail({
            to: participant.email,
            threadId: reply.gmailThreadId,
            subject: `Re: ${training.emailTemplateSubject}`,
            body:
              `Hi ${participant.name}, we couldn't find a submission from this email address for ${training.name}. ` +
              "Could you double-check the email you used on the form, or resubmit using this address? Thanks!",
          });
          actionTaken = "Not found in response sheet — asked participant to verify their email";
        }
        break;
      }
    }
  }

  await prisma.aIClassification.create({
    data: {
      emailReplyId: reply.id,
      category: result.category,
      confidence: result.confidence,
      extractedDate: result.extractedDate,
      rawModelOutput: { reasoning: result.reasoning },
      needsReview,
      actionTaken,
    },
  });
  await prisma.emailReply.update({ where: { id: reply.id }, data: { processedAt: now } });
  await logAction({
    trainingId: training.id,
    participantId: participant.id,
    action: "ai_reply.classified",
    detail: { category: result.category, confidence: result.confidence, needsReview, actionTaken },
  });
}
