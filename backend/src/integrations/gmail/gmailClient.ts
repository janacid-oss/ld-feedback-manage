import { gmail_v1, google } from "googleapis";
import { env } from "../../config/env";
import { getServiceAccountAuth } from "../google-auth/serviceAccountAuth";

const SCOPES = [
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.readonly",
];

function getClient(): gmail_v1.Gmail {
  const auth = getServiceAccountAuth(SCOPES, env.gmailSenderEmail);
  return google.gmail({ version: "v1", auth });
}

function base64url(input: string): string {
  return Buffer.from(input, "utf-8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function buildRawMessage(params: { to: string; subject: string; body: string }): string {
  const mime =
    `From: ${env.gmailSenderEmail}\r\n` +
    `To: ${params.to}\r\n` +
    `Subject: ${params.subject}\r\n` +
    `MIME-Version: 1.0\r\n` +
    `Content-Type: text/plain; charset="UTF-8"\r\n\r\n` +
    params.body;
  return base64url(mime);
}

export interface SentMessage {
  gmailMessageId: string;
  gmailThreadId: string;
}

/**
 * Sends a reminder. Passing an existing threadId does a best-effort visual
 * grouping in Gmail; our own reply-matching (see jobs/tick.ts) relies on the
 * threadId we store per Reminder row, not on Gmail's own threading heuristics.
 */
export async function sendEmail(params: { to: string; subject: string; body: string; threadId?: string }): Promise<SentMessage> {
  const gmail = getClient();
  const { data } = await gmail.users.messages.send({
    userId: "me",
    requestBody: {
      raw: buildRawMessage(params),
      threadId: params.threadId,
    },
  });
  if (!data.id || !data.threadId) throw new Error("Gmail send did not return an id/threadId");
  return { gmailMessageId: data.id, gmailThreadId: data.threadId };
}

export interface InboundMessage {
  gmailMessageId: string;
  fromEmail: string;
  receivedAt: Date;
  bodyText: string;
}

function extractPlainText(payload?: gmail_v1.Schema$MessagePart): string {
  if (!payload) return "";
  if (payload.mimeType === "text/plain" && payload.body?.data) {
    return Buffer.from(payload.body.data, "base64").toString("utf-8");
  }
  for (const part of payload.parts ?? []) {
    const text = extractPlainText(part);
    if (text) return text;
  }
  if (payload.mimeType === "text/html" && payload.body?.data) {
    return Buffer.from(payload.body.data, "base64").toString("utf-8").replace(/<[^>]+>/g, " ");
  }
  return "";
}

function headerValue(payload: gmail_v1.Schema$MessagePart | undefined, name: string): string {
  return payload?.headers?.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value ?? "";
}

/** New messages in a thread, sent after `sinceMs`, from anyone other than our own sending mailbox. */
export async function listNewMessagesInThread(threadId: string, sinceMs: number): Promise<InboundMessage[]> {
  const gmail = getClient();
  const { data } = await gmail.users.threads.get({ userId: "me", id: threadId, format: "full" });
  const messages = data.messages ?? [];
  const results: InboundMessage[] = [];
  for (const message of messages) {
    const internalDate = Number(message.internalDate ?? 0);
    if (internalDate <= sinceMs) continue;
    const from = headerValue(message.payload, "From");
    if (from.toLowerCase().includes(env.gmailSenderEmail.toLowerCase())) continue;
    const emailMatch = from.match(/[\w.+-]+@[\w-]+\.[\w.-]+/);
    results.push({
      gmailMessageId: message.id!,
      fromEmail: emailMatch ? emailMatch[0].toLowerCase() : from,
      receivedAt: new Date(internalDate),
      bodyText: extractPlainText(message.payload).trim(),
    });
  }
  return results;
}
