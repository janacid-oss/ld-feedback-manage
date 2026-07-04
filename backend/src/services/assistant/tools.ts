import Anthropic from "@anthropic-ai/sdk";
import { prisma } from "../../db/prisma";
import { getTrainingDetail } from "../trainingService";
import * as trainingService from "../trainingService";
import * as participantService from "../participantService";
import { getLatestSnapshot } from "../analytics/analyticsService";
import { resolveParticipantByName, resolveTrainingByName } from "./nameResolver";
import { ValidationFailedError } from "../errors";

export interface ToolContext {
  trainingId?: string;
  userId: string;
}

export interface ToolDefinition {
  schema: Anthropic.Tool;
  isWrite: boolean;
  /** Read tools: executed immediately and fed back to Claude. Write tools: executed only from /assistant/confirm. */
  execute: (input: any, ctx: ToolContext) => Promise<unknown>;
  /** Human-readable confirmation summary — required for write tools. */
  describe?: (input: any) => Promise<string>;
}

async function trainingFromInput(input: { trainingName?: string }, ctx: ToolContext) {
  if (input.trainingName) return resolveTrainingByName(input.trainingName);
  if (ctx.trainingId) return prisma.training.findFirstOrThrow({ where: { id: ctx.trainingId } });
  throw new ValidationFailedError("Which training did you mean?");
}

const nameParam = { type: "string" as const };

export const TOOLS: Record<string, ToolDefinition> = {
  list_pending_participants: {
    isWrite: false,
    schema: {
      name: "list_pending_participants",
      description: "List participants who have not yet submitted feedback for a training.",
      input_schema: {
        type: "object",
        properties: { trainingName: nameParam },
      },
    },
    execute: async (input, ctx) => {
      const training = await trainingFromInput(input, ctx);
      const participants = await prisma.participant.findMany({
        where: { trainingId: training.id, status: { in: ["PENDING", "DELAYED"] } },
        orderBy: { name: "asc" },
      });
      return {
        training: training.name,
        count: participants.length,
        participants: participants.map((p) => ({ name: p.name, email: p.email, status: p.status, reminderCount: p.reminderCount })),
      };
    },
  },

  list_ignored_participants: {
    isWrite: false,
    schema: {
      name: "list_ignored_participants",
      description: "List participants who have received the maximum reminders (or 3+, if no max is configured) with no reply or submission.",
      input_schema: { type: "object", properties: { trainingName: nameParam } },
    },
    execute: async (input, ctx) => {
      const training = await trainingFromInput(input, ctx);
      const threshold = training.maxReminderCount ?? 3;
      const participants = await prisma.participant.findMany({
        where: { trainingId: training.id, status: { in: ["PENDING", "DELAYED"] }, reminderCount: { gte: threshold } },
        orderBy: { reminderCount: "desc" },
      });
      return {
        training: training.name,
        count: participants.length,
        participants: participants.map((p) => ({ name: p.name, email: p.email, reminderCount: p.reminderCount })),
      };
    },
  },

  summarize_training: {
    isWrite: false,
    schema: {
      name: "summarize_training",
      description: "Get the AI-generated analytics summary (completion rate, timing, reply themes, suggestions) for a training.",
      input_schema: { type: "object", properties: { trainingName: nameParam } },
    },
    execute: async (input, ctx) => {
      const training = await trainingFromInput(input, ctx);
      const snapshot = await getLatestSnapshot(training.id);
      return { training: training.name, ...snapshot };
    },
  },

  compare_trainings: {
    isWrite: false,
    schema: {
      name: "compare_trainings",
      description: "Compare completion rates and reminder volume across multiple trainings.",
      input_schema: {
        type: "object",
        properties: { trainingNames: { type: "array", items: { type: "string" } } },
        required: ["trainingNames"],
      },
    },
    execute: async (input: { trainingNames: string[] }) => {
      const trainings = await Promise.all(input.trainingNames.map((n) => resolveTrainingByName(n)));
      const details = await Promise.all(trainings.map((t) => getTrainingDetail(t.id)));
      return details.map((d) => ({
        name: d.name,
        completionPercentage: d.completionPercentage,
        participantCount: d.participantCount,
        reminderCount: d.reminderCount,
      }));
    },
  },

  pause_training: {
    isWrite: true,
    schema: {
      name: "pause_training",
      description: "Pause reminders and sheet polling for an entire training.",
      input_schema: { type: "object", properties: { trainingName: nameParam }, required: ["trainingName"] },
    },
    describe: async (input) => `Pause the training "${input.trainingName}" — no reminders will send until resumed.`,
    execute: async (input, ctx) => {
      const training = await resolveTrainingByName(input.trainingName);
      return trainingService.pauseTraining(training.id, ctx.userId);
    },
  },

  resume_training: {
    isWrite: true,
    schema: {
      name: "resume_training",
      description: "Resume a paused training.",
      input_schema: { type: "object", properties: { trainingName: nameParam }, required: ["trainingName"] },
    },
    describe: async (input) => `Resume the training "${input.trainingName}".`,
    execute: async (input, ctx) => {
      const training = await resolveTrainingByName(input.trainingName);
      return trainingService.resumeTraining(training.id, ctx.userId);
    },
  },

  stop_training: {
    isWrite: true,
    schema: {
      name: "stop_training",
      description: "Stop a training early, ending reminders for good.",
      input_schema: { type: "object", properties: { trainingName: nameParam }, required: ["trainingName"] },
    },
    describe: async (input) => `Stop the training "${input.trainingName}" — this ends it early and reminders won't resume.`,
    execute: async (input, ctx) => {
      const training = await resolveTrainingByName(input.trainingName);
      return trainingService.stopTraining(training.id, ctx.userId);
    },
  },

  pause_participant: {
    isWrite: true,
    schema: {
      name: "pause_participant",
      description: "Stop reminders for one specific participant, without changing their status (e.g. they asked for a short break, not a permanent stop).",
      input_schema: {
        type: "object",
        properties: { participantName: nameParam, trainingName: nameParam },
        required: ["participantName"],
      },
    },
    describe: async (input) => `Pause reminders for ${input.participantName}${input.trainingName ? ` in ${input.trainingName}` : ""}.`,
    execute: async (input, ctx) => {
      const training = input.trainingName ? await resolveTrainingByName(input.trainingName) : undefined;
      const participant = await resolveParticipantByName(input.participantName, training?.id ?? ctx.trainingId);
      return participantService.updateParticipant(
        participant.trainingId,
        participant.id,
        { nextReminderAt: null, statusReason: "Paused via AI Assistant" },
        ctx.userId
      );
    },
  },

  resume_participant: {
    isWrite: true,
    schema: {
      name: "resume_participant",
      description: "Resume reminders for a specific participant that was previously paused.",
      input_schema: {
        type: "object",
        properties: { participantName: nameParam, trainingName: nameParam },
        required: ["participantName"],
      },
    },
    describe: async (input) => `Resume reminders for ${input.participantName}${input.trainingName ? ` in ${input.trainingName}` : ""}.`,
    execute: async (input, ctx) => {
      const training = input.trainingName ? await resolveTrainingByName(input.trainingName) : undefined;
      const participant = await resolveParticipantByName(input.participantName, training?.id ?? ctx.trainingId);
      if (!["PENDING", "DELAYED"].includes(participant.status)) {
        throw new ValidationFailedError(`${participant.name} is ${participant.status}, not paused`);
      }
      return participantService.updateParticipant(
        participant.trainingId,
        participant.id,
        { nextReminderAt: new Date(), statusReason: null },
        ctx.userId
      );
    },
  },

  exclude_participant: {
    isWrite: true,
    schema: {
      name: "exclude_participant",
      description: "Mark a participant as excluded (wasn't actually part of the training) and stop their reminders permanently.",
      input_schema: {
        type: "object",
        properties: { participantName: nameParam, trainingName: nameParam, reason: nameParam },
        required: ["participantName"],
      },
    },
    describe: async (input) => `Exclude ${input.participantName}${input.trainingName ? ` from ${input.trainingName}` : ""} — reminders stop permanently.`,
    execute: async (input, ctx) => {
      const training = input.trainingName ? await resolveTrainingByName(input.trainingName) : undefined;
      const participant = await resolveParticipantByName(input.participantName, training?.id ?? ctx.trainingId);
      return participantService.updateParticipant(
        participant.trainingId,
        participant.id,
        { status: "EXCLUDED", nextReminderAt: null, statusReason: input.reason ?? "Excluded via AI Assistant" },
        ctx.userId
      );
    },
  },

  extend_deadline: {
    isWrite: true,
    schema: {
      name: "extend_deadline",
      description:
        "Push the reminder deadline forward by N days — for one participant if participantName is given, otherwise for the whole training's stop date.",
      input_schema: {
        type: "object",
        properties: { participantName: nameParam, trainingName: nameParam, days: { type: "number" } },
        required: ["days"],
      },
    },
    describe: async (input) =>
      input.participantName
        ? `Extend ${input.participantName}'s next reminder by ${input.days} day(s).`
        : `Extend "${input.trainingName ?? "this training"}"'s reminder deadline by ${input.days} day(s).`,
    execute: async (input, ctx) => {
      if (input.participantName) {
        const training = input.trainingName ? await resolveTrainingByName(input.trainingName) : undefined;
        const participant = await resolveParticipantByName(input.participantName, training?.id ?? ctx.trainingId);
        return participantService.extendParticipantDeadline(participant.id, input.days, ctx.userId);
      }
      const training = await trainingFromInput(input, ctx);
      return trainingService.extendTrainingDeadline(training.id, input.days, ctx.userId);
    },
  },
};

export const TOOL_SCHEMAS: Anthropic.Tool[] = Object.values(TOOLS).map((t) => t.schema);
