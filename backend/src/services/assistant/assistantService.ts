import { randomUUID } from "crypto";
import Anthropic from "@anthropic-ai/sdk";
import jwt from "jsonwebtoken";
import { anthropic, CLAUDE_MODEL } from "../../integrations/claude/claudeClient";
import { env } from "../../config/env";
import { AppError } from "../errors";
import { TOOL_SCHEMAS, TOOLS, ToolContext } from "./tools";

const ACTION_TOKEN_TTL_SECONDS = 5 * 60;

const SYSTEM_PROMPT =
  "You are the AI Assistant inside an L&D Feedback Manager tool. Admins ask you things like " +
  '"show pending participants", "who has ignored all reminders?", "pause reminders for John", ' +
  '"extend reminders by two days", "summarize participant feedback", "compare completion rates". ' +
  "Use the available tools to answer. For read-only questions, call the matching tool and then answer " +
  "naturally, including the specifics (names, counts) the admin asked for. If a request doesn't map to " +
  "any tool or is ambiguous, ask a clarifying question instead of guessing.";

export interface AssistantReply {
  conversationId: string;
  reply: string;
  pendingAction: { actionToken: string; summary: string; expiresAt: string } | null;
}

interface ActionTokenPayload {
  tool: string;
  input: unknown;
  trainingId?: string;
  userId: string;
}

function textOf(response: Anthropic.Message): string {
  return response.content
    .filter((c): c is Anthropic.TextBlock => c.type === "text")
    .map((c) => c.text)
    .join("\n")
    .trim();
}

export async function handleMessage(params: { message: string; trainingId?: string; conversationId?: string; userId: string }): Promise<AssistantReply> {
  const conversationId = params.conversationId ?? randomUUID();
  const ctx: ToolContext = { trainingId: params.trainingId, userId: params.userId };

  const first = await anthropic.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 1024,
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: params.message }],
    tools: TOOL_SCHEMAS,
  });

  const toolUse = first.content.find((c): c is Anthropic.ToolUseBlock => c.type === "tool_use");
  if (!toolUse) {
    return { conversationId, reply: textOf(first) || "I'm not sure how to help with that.", pendingAction: null };
  }

  const tool = TOOLS[toolUse.name];
  if (!tool) {
    return { conversationId, reply: "That action isn't available.", pendingAction: null };
  }

  if (tool.isWrite) {
    const summary = await tool.describe!(toolUse.input);
    const payload: ActionTokenPayload = { tool: toolUse.name, input: toolUse.input, trainingId: params.trainingId, userId: params.userId };
    const actionToken = jwt.sign(payload, env.sessionSecret, { expiresIn: ACTION_TOKEN_TTL_SECONDS });
    return {
      conversationId,
      reply: textOf(first) || `Here's what I'll do: ${summary}`,
      pendingAction: {
        actionToken,
        summary,
        expiresAt: new Date(Date.now() + ACTION_TOKEN_TTL_SECONDS * 1000).toISOString(),
      },
    };
  }

  const result = await tool.execute(toolUse.input, ctx);
  const second = await anthropic.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 1024,
    system: SYSTEM_PROMPT,
    messages: [
      { role: "user", content: params.message },
      { role: "assistant", content: first.content },
      {
        role: "user",
        content: [{ type: "tool_result", tool_use_id: toolUse.id, content: JSON.stringify(result) }],
      },
    ],
    tools: TOOL_SCHEMAS,
  });

  return { conversationId, reply: textOf(second) || JSON.stringify(result), pendingAction: null };
}

export async function confirmAction(actionToken: string): Promise<string> {
  let payload: ActionTokenPayload;
  try {
    payload = jwt.verify(actionToken, env.sessionSecret) as ActionTokenPayload;
  } catch {
    throw new AppError(410, "ACTION_EXPIRED", "This action has expired — ask the assistant again.");
  }
  const tool = TOOLS[payload.tool];
  if (!tool?.isWrite) throw new AppError(400, "INVALID_ACTION", "Unknown action");

  await tool.execute(payload.input, { trainingId: payload.trainingId, userId: payload.userId });
  return (await tool.describe!(payload.input)) + " Done.";
}
