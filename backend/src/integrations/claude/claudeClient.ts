import Anthropic from "@anthropic-ai/sdk";
import { env } from "../../config/env";

export const anthropic = new Anthropic({ apiKey: env.anthropicApiKey });
export const CLAUDE_MODEL = env.claudeModel;

export interface ReplyClassification {
  category: "DELAYED" | "EXCLUDED" | "OPTED_OUT" | "CLAIMS_COMPLETED" | "UNCLEAR";
  confidence: number;
  extractedDate: Date | null;
  reasoning: string;
}

const CLASSIFY_TOOL: Anthropic.Tool = {
  name: "classify_reply",
  description: "Classify a participant's email reply to a feedback-form reminder.",
  input_schema: {
    type: "object",
    properties: {
      category: {
        type: "string",
        enum: ["DELAYED", "EXCLUDED", "OPTED_OUT", "CLAIMS_COMPLETED", "UNCLEAR"],
        description:
          "DELAYED = will submit later. EXCLUDED = wasn't part of this training. OPTED_OUT = asked to stop reminders. " +
          "CLAIMS_COMPLETED = says they already submitted. UNCLEAR = doesn't clearly fit any of the above.",
      },
      confidence: { type: "number", description: "0 to 1" },
      extractedDate: {
        type: "string",
        description: "Only for DELAYED with a resolvable date (e.g. 'tomorrow' -> an ISO 8601 date). Omit otherwise.",
      },
      reasoning: { type: "string", description: "One sentence explaining the classification." },
    },
    required: ["category", "confidence", "reasoning"],
  },
};

export async function classifyReply(params: {
  replyText: string;
  participantName: string;
  trainingName: string;
  now: Date;
}): Promise<ReplyClassification> {
  const response = await anthropic.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 512,
    system:
      `Today's date is ${params.now.toISOString().slice(0, 10)}. ` +
      "You classify replies to L&D training-feedback reminder emails. Always call classify_reply.",
    messages: [
      {
        role: "user",
        content:
          `Participant: ${params.participantName}\nTraining: ${params.trainingName}\n\nReply:\n"""\n${params.replyText}\n"""`,
      },
    ],
    tools: [CLASSIFY_TOOL],
    tool_choice: { type: "tool", name: "classify_reply" },
  });

  const block = response.content.find((c): c is Anthropic.ToolUseBlock => c.type === "tool_use");
  if (!block) throw new Error("Claude did not return a classify_reply tool call");
  const input = block.input as {
    category: ReplyClassification["category"];
    confidence: number;
    extractedDate?: string;
    reasoning: string;
  };
  return {
    category: input.category,
    confidence: input.confidence,
    extractedDate: input.extractedDate ? new Date(input.extractedDate) : null,
    reasoning: input.reasoning,
  };
}

const ANALYTICS_TOOL: Anthropic.Tool = {
  name: "submit_analytics",
  description: "Submit the AI analytics summary and suggestions for a training.",
  input_schema: {
    type: "object",
    properties: {
      summaryText: { type: "string", description: "2-4 sentences on completion, timing, and reply themes." },
      suggestionsText: { type: "string", description: "1-3 concrete, actionable suggestions for future trainings." },
    },
    required: ["summaryText", "suggestionsText"],
  },
};

export async function generateAnalyticsSummary(stats: Record<string, unknown>): Promise<{ summaryText: string; suggestionsText: string }> {
  const response = await anthropic.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 512,
    system: "You write concise, factual analytics summaries for an L&D team about training feedback completion. Always call submit_analytics.",
    messages: [{ role: "user", content: `Stats:\n${JSON.stringify(stats, null, 2)}` }],
    tools: [ANALYTICS_TOOL],
    tool_choice: { type: "tool", name: "submit_analytics" },
  });
  const block = response.content.find((c): c is Anthropic.ToolUseBlock => c.type === "tool_use");
  if (!block) throw new Error("Claude did not return a submit_analytics tool call");
  return block.input as { summaryText: string; suggestionsText: string };
}
