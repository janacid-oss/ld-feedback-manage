import { Router } from "express";
import { asyncHandler } from "../middleware/asyncHandler";
import { requireSession } from "../middleware/auth";
import { getLatestSnapshot, refreshSnapshot } from "../services/analytics/analyticsService";

export const analyticsRouter = Router({ mergeParams: true });
analyticsRouter.use(requireSession);

analyticsRouter.get(
  "/",
  asyncHandler(async (req, res) => {
    res.json(await getLatestSnapshot(req.params.trainingId));
  })
);

analyticsRouter.post(
  "/refresh",
  asyncHandler(async (req, res) => {
    await refreshSnapshot(req.params.trainingId);
    res.status(202).json({ started: true });
  })
);
