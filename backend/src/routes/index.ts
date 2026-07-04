import { Router } from "express";
import { authRouter } from "./auth";
import { trainingsRouter } from "./trainings";
import { participantsRouter, importPreviewRouter } from "./participants";
import { remindersRouter } from "./reminders";
import { repliesRouter } from "./replies";
import { analyticsRouter } from "./analytics";
import { reportsRouter } from "./reports";
import { assistantRouter } from "./assistant";

export const apiRouter = Router();

apiRouter.use("/auth", authRouter);
apiRouter.use("/participants", importPreviewRouter);
apiRouter.use("/trainings/:trainingId/participants", participantsRouter);
apiRouter.use("/trainings/:trainingId/reminders", remindersRouter);
apiRouter.use("/trainings/:trainingId/replies", repliesRouter);
apiRouter.use("/trainings/:trainingId/analytics", analyticsRouter);
apiRouter.use("/trainings/:trainingId/reports", reportsRouter);
apiRouter.use("/trainings", trainingsRouter);
apiRouter.use("/assistant", assistantRouter);
