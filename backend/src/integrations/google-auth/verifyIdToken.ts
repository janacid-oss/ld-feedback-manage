import { OAuth2Client } from "google-auth-library";
import { env } from "../../config/env";

const client = new OAuth2Client(env.googleOAuthClientId);

export interface VerifiedGoogleUser {
  googleSub: string;
  email: string;
  name: string;
  pictureUrl?: string;
}

export class DomainNotAllowedError extends Error {}

/** Verifies a Google Identity Services ID token and enforces the Workspace domain restriction (docs/01-architecture.md §4.4). */
export async function verifyGoogleIdToken(idToken: string): Promise<VerifiedGoogleUser> {
  const ticket = await client.verifyIdToken({
    idToken,
    audience: env.googleOAuthClientId,
  });
  const payload = ticket.getPayload();
  if (!payload || !payload.email || !payload.sub) {
    throw new Error("Invalid Google ID token payload");
  }
  if (payload.hd !== env.allowedWorkspaceDomain) {
    throw new DomainNotAllowedError(`Domain ${payload.hd ?? "unknown"} is not allowed`);
  }
  return {
    googleSub: payload.sub,
    email: payload.email,
    name: payload.name ?? payload.email,
    pictureUrl: payload.picture,
  };
}
