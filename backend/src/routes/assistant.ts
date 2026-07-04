import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../middleware/asyncHandler";
import { requireSession } from "../middleware/auth";
import { confirmAction, handleMessage } from "../services/assistant/assistantService";

export const assistantRouter = Router();
assistantRouter.use(requireSession);

const messageSchema = z.object({
  message: z.string().min(1),
  trainingId: z.string().optional(),
  conversationId: z.string().optional(),
});

assistantRouter.post(
  "/messages",
  asyncHandler(async (req, res) => {
    const input = messageSchema.parse(req.body);
    res.json(await handleMessage({ ...input, userId: req.user!.userId }));
  })
);

const confirmSchema = z.object({ actionToken: z.string() });

assistantRouter.post(
  "/confirm",
  asyncHandler(async (req, res) => {
    const { actionToken } = confirmSchema.parse(req.body);
    const result = await confirmAction(actionToken);
    res.json({ result });
  })
);
