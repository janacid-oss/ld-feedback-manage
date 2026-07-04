import { Router } from "express";
import { asyncHandler } from "../middleware/asyncHandler";
import { requireInternalSecret } from "../middleware/internalAuth";
import { runTick } from "../jobs/tick";

export const internalRouter = Router();

internalRouter.post(
  "/tick",
  requireInternalSecret,
  asyncHandler(async (_req, res) => {
    res.json(await runTick());
  })
);
