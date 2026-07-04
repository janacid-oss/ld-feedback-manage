// backend/src/config/env.ts fails fast if any required var is missing — that's
// the right behavior for the real app, but it means even importing a module
// that transitively imports env.ts needs every var set. This file gives unit
// tests harmless dummy values so they can exercise pure logic without real
// Google/Anthropic credentials. Runs before test files load (vitest setupFiles).
process.env.SESSION_SECRET ??= "test-secret";
process.env.GOOGLE_OAUTH_CLIENT_ID ??= "test-client-id";
process.env.ALLOWED_WORKSPACE_DOMAIN ??= "example.com";
process.env.GOOGLE_SERVICE_ACCOUNT_KEY_BASE64 ??= Buffer.from(JSON.stringify({ client_email: "test@example.com", private_key: "test" })).toString(
  "base64"
);
process.env.GMAIL_SENDER_EMAIL ??= "learning@example.com";
process.env.DRIVE_ROOT_FOLDER_ID ??= "test-folder-id";
process.env.ANTHROPIC_API_KEY ??= "test-anthropic-key";
process.env.INTERNAL_TICK_SECRET ??= "test-tick-secret";
