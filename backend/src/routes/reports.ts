import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../middleware/asyncHandler";
import { requireSession } from "../middleware/auth";
import { generateReport } from "../services/reportService";

export const reportsRouter = Router({ mergeParams: true });
reportsRouter.use(requireSession);

const bodySchema = z.object({
  types: z.array(z.enum(["PARTICIPANT_STATUS", "PENDING", "COMPLETED", "REMINDER_HISTORY", "AI_INSIGHTS"])).min(1),
  format: z.enum(["csv", "pdf"]),
  saveToDrive: z.boolean().default(false),
});

reportsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const body = bodySchema.parse(req.body);
    res.json(await generateReport({ trainingId: req.params.trainingId, ...body }));
  })
);
