import "dotenv/config";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required env var: ${name}`);
  return value;
}

export const env = {
  port: Number(process.env.PORT ?? 8080),
  frontendOrigin: process.env.FRONTEND_ORIGIN ?? "http://localhost:5173",

  sessionSecret: required("SESSION_SECRET"),

  googleOAuthClientId: required("GOOGLE_OAUTH_CLIENT_ID"),
  allowedWorkspaceDomain: required("ALLOWED_WORKSPACE_DOMAIN"),

  googleServiceAccountKeyBase64: required("GOOGLE_SERVICE_ACCOUNT_KEY_BASE64"),
  gmailSenderEmail: required("GMAIL_SENDER_EMAIL"),
  driveRootFolderId: required("DRIVE_ROOT_FOLDER_ID"),

  anthropicApiKey: required("ANTHROPIC_API_KEY"),
  claudeModel: process.env.CLAUDE_MODEL ?? "claude-sonnet-4-6",

  internalTickSecret: required("INTERNAL_TICK_SECRET"),

  aiConfidenceThreshold: Number(process.env.AI_CONFIDENCE_THRESHOLD ?? 0.7),
};

export function getServiceAccountCredentials(): { client_email: string; private_key: string } {
  const json = Buffer.from(env.googleServiceAccountKeyBase64, "base64").toString("utf-8");
  const parsed = JSON.parse(json);
  return { client_email: parsed.client_email, private_key: parsed.private_key };
}
