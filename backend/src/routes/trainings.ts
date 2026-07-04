import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../middleware/asyncHandler";
import { requireSession } from "../middleware/auth";
import * as trainingService from "../services/trainingService";
import { commitImport } from "../services/importService";

export const trainingsRouter = Router();
trainingsRouter.use(requireSession);

const listQuerySchema = z.object({
  status: z.enum(["DRAFT", "RUNNING", "PAUSED", "COMPLETED"]).optional(),
  search: z.string().optional(),
  page: z.coerce.number().min(1).default(1),
  pageSize: z.coerce.number().min(1).max(200).default(50),
});

trainingsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    const filters = listQuerySchema.parse(req.query);
    res.json(await trainingService.listTrainings(filters));
  })
);

const createSchema = z.object({
  name: z.string().min(1),
  trainingDate: z.coerce.date(),
  feedbackFormUrl: z.string().url(),
  responseSheetUrl: z.string().url(),
  emailColumnHeader: z.string().optional(),
  reminderStartAt: z.coerce.date(),
  reminderFrequencyValue: z.number().int().positive(),
  reminderFrequencyUnit: z.enum(["HOURS", "DAYS"]),
  reminderEndAt: z.coerce.date().nullable().optional(),
  maxReminderCount: z.number().int().positive().nullable().optional(),
  emailTemplateSubject: z.string().min(1),
  emailTemplateBody: z.string().min(1),
  importToken: z.string().optional(),
  action: z.enum(["draft", "start"]),
});

trainingsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const input = createSchema.parse(req.body);
    const training = await trainingService.createTraining({ ...input, createdById: req.user!.userId });
    res.status(201).json(training);
  })
);

trainingsRouter.get(
  "/:trainingId",
  asyncHandler(async (req, res) => {
    res.json(await trainingService.getTrainingDetail(req.params.trainingId));
  })
);

const patchSchema = z.object({
  reminderStartAt: z.coerce.date().optional(),
  reminderFrequencyValue: z.number().int().positive().optional(),
  reminderFrequencyUnit: z.enum(["HOURS", "DAYS"]).optional(),
  reminderEndAt: z.coerce.date().nullable().optional(),
  maxReminderCount: z.number().int().positive().nullable().optional(),
  emailTemplateSubject: z.string().min(1).optional(),
  emailTemplateBody: z.string().min(1).optional(),
});

trainingsRouter.patch(
  "/:trainingId",
  asyncHandler(async (req, res) => {
    const patch = patchSchema.parse(req.body);
    res.json(await trainingService.updateTraining(req.params.trainingId, patch, req.user!.userId));
  })
);

trainingsRouter.delete(
  "/:trainingId",
  asyncHandler(async (req, res) => {
    await trainingService.deleteTraining(req.params.trainingId, req.user!.userId);
    res.status(204).send();
  })
);

trainingsRouter.post(
  "/:trainingId/start",
  asyncHandler(async (req, res) => {
    res.json(await trainingService.activateTraining(req.params.trainingId));
  })
);
trainingsRouter.post(
  "/:trainingId/pause",
  asyncHandler(async (req, res) => {
    res.json(await trainingService.pauseTraining(req.params.trainingId, req.user!.userId));
  })
);
trainingsRouter.post(
  "/:trainingId/resume",
  asyncHandler(async (req, res) => {
    res.json(await trainingService.resumeTraining(req.params.trainingId, req.user!.userId));
  })
);
trainingsRouter.post(
  "/:trainingId/stop",
  asyncHandler(async (req, res) => {
    res.json(await trainingService.stopTraining(req.params.trainingId, req.user!.userId));
  })
);

const commitImportSchema = z.object({ importToken: z.string() });
trainingsRouter.post(
  "/:trainingId/participants/import",
  asyncHandler(async (req, res) => {
    const { importToken } = commitImportSchema.parse(req.body);
    const imported = await commitImport(req.params.trainingId, importToken);
    res.status(201).json({ imported });
  })
);
