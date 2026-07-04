import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { asyncHandler } from "../middleware/asyncHandler";
import { requireSession } from "../middleware/auth";
import * as participantService from "../services/participantService";
import { parseParticipantFile } from "../services/importService";

const upload = multer({ limits: { fileSize: 5 * 1024 * 1024 } });

export const participantsRouter = Router({ mergeParams: true });
participantsRouter.use(requireSession);

const listQuerySchema = z.object({
  status: z.enum(["PENDING", "COMPLETED", "DELAYED", "OPTED_OUT", "EXCLUDED", "INVALID_EMAIL"]).optional(),
  search: z.string().optional(),
  department: z.string().optional(),
  page: z.coerce.number().min(1).default(1),
  pageSize: z.coerce.number().min(1).max(200).default(50),
});

participantsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const filters = listQuerySchema.parse(req.query);
    res.json(await participantService.listParticipants(req.params.trainingId, filters));
  })
);

const patchSchema = z.object({
  status: z.enum(["PENDING", "COMPLETED", "DELAYED", "OPTED_OUT", "EXCLUDED", "INVALID_EMAIL"]).optional(),
  statusReason: z.string().nullable().optional(),
  nextReminderAt: z.coerce.date().nullable().optional(),
});

participantsRouter.patch(
  "/:participantId",
  asyncHandler(async (req, res) => {
    const patch = patchSchema.parse(req.body);
    res.json(
      await participantService.updateParticipant(req.params.trainingId, req.params.participantId, patch, req.user!.userId)
    );
  })
);

participantsRouter.post(
  "/:participantId/send-reminder-now",
  asyncHandler(async (req, res) => {
    res.json(await participantService.sendReminderNow(req.params.trainingId, req.params.participantId, req.user!.userId));
  })
);

// Training-agnostic preview endpoint, mounted separately at /participants/import/preview (see routes/index.ts).
export const importPreviewRouter = Router();
importPreviewRouter.use(requireSession);
importPreviewRouter.post(
  "/import/preview",
  upload.single("file"),
  asyncHandler(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "file is required" } });
    res.json(parseParticipantFile(req.file.buffer));
  })
);
