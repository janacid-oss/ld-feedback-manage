import { prisma } from "../db/prisma";
import { runTickForTraining } from "../services/reminder-engine/reminderEngine";
import { checkRepliesForTraining } from "../services/classification/replyCheck";

export interface TickSummary {
  trainingsProcessed: number;
  remindersSent: number;
  repliesClassified: number;
}

/**
 * Called by /internal/tick (Cloud Scheduler). Processes each RUNNING
 * training sequentially — see docs/01-architecture.md §9 for the Cloud Tasks
 * fan-out this would become if per-tick volume ever demands it.
 */
export async function runTick(): Promise<TickSummary> {
  const trainings = await prisma.training.findMany({ where: { status: "RUNNING", deletedAt: null } });

  let remindersSent = 0;
  let repliesClassified = 0;

  for (const training of trainings) {
    try {
      repliesClassified += await checkRepliesForTraining(training);
      const result = await runTickForTraining(training);
      remindersSent += result.remindersSent;
    } catch (err) {
      console.error(`Tick failed for training ${training.id} (${training.name}):`, err);
    }
  }

  return { trainingsProcessed: trainings.length, remindersSent, repliesClassified };
}
