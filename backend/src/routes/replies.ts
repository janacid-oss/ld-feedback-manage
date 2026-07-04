import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db/prisma";
import { asyncHandler } from "../middleware/asyncHandler";
import { requireSession } from "../middleware/auth";
import { logAction } from "../services/auditLog";

export const repliesRouter = Router({ mergeParams: true });
repliesRouter.use(requireSession);

const querySchema = z.object({ needsReview: z.coerce.boolean().optional() });

repliesRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const { needsReview } = querySchema.parse(req.query);
    const replies = await prisma.emailReply.findMany({
      where: {
        trainingId: req.params.trainingId,
        ...(needsReview !== undefined && { classification: { needsReview } }),
      },
      include: { participant: true, classification: true },
      orderBy: { receivedAt: "desc" },
    });
    res.json(
      replies.map((r) => ({
        id: r.id,
        participantId: r.participantId,
        participantName: r.participant.name,
        receivedAt: r.receivedAt,
        rawBodyText: r.rawBodyText,
        classification: r.classification
          ? {
              category: r.classification.category,
              confidence: r.classification.confidence,
              needsReview: r.classification.needsReview,
              actionTaken: r.classification.actionTaken,
            }
          : null,
      }))
    );
  })
);

const resolveSchema = z.object({
  status: z.enum(["PENDING", "COMPLETED", "DELAYED", "OPTED_OUT", "EXCLUDED", "INVALID_EMAIL"]),
});

repliesRouter.post(
  "/:replyId/resolve",
  asyncHandler(async (req, res) => {
    const { status } = resolveSchema.parse(req.body);
    const reply = await prisma.emailReply.findFirstOrThrow({
      where: { id: req.params.replyId, trainingId: req.params.trainingId },
    });
    await prisma.$transaction([
      prisma.participant.update({ where: { id: reply.participantId }, data: { status } }),
      prisma.aIClassification.update({
        where: { emailReplyId: reply.id },
        data: { needsReview: false, reviewedById: req.user!.userId, reviewedAt: new Date(), actionTaken: `Manually resolved to ${status}` },
      }),
    ]);
    await logAction({
      userId: req.user!.userId,
      trainingId: req.params.trainingId,
      participantId: reply.participantId,
      action: "reply.manually_resolved",
      detail: { status },
    });
    res.status(200).json({ resolved: true });
  })
);
