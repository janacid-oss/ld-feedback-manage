import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db/prisma";
import { asyncHandler } from "../middleware/asyncHandler";
import { requireSession } from "../middleware/auth";

export const remindersRouter = Router({ mergeParams: true });
remindersRouter.use(requireSession);

const querySchema = z.object({
  participantId: z.string().optional(),
  page: z.coerce.number().min(1).default(1),
  pageSize: z.coerce.number().min(1).max(200).default(50),
});

remindersRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const { participantId, page, pageSize } = querySchema.parse(req.query);
    const where = { trainingId: req.params.trainingId, ...(participantId && { participantId }) };
    const [items, total] = await Promise.all([
      prisma.reminder.findMany({
        where,
        include: { participant: true },
        orderBy: { sentAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.reminder.count({ where }),
    ]);
    res.json({
      items: items.map((r) => ({ id: r.id, participantId: r.participantId, participantName: r.participant.name, sentAt: r.sentAt, subject: r.subject })),
      total,
    });
  })
);
