import jwt from "jsonwebtoken";
import { env } from "../config/env";

export const SESSION_COOKIE = "ldfm_session";
const SESSION_TTL = "12h";

export interface SessionPayload {
  userId: string;
  email: string;
  name: string;
}

export function signSession(payload: SessionPayload): string {
  return jwt.sign(payload, env.sessionSecret, { expiresIn: SESSION_TTL });
}

export function verifySession(token: string): SessionPayload {
  return jwt.verify(token, env.sessionSecret) as SessionPayload;
}

export const sessionCookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "lax" as const,
  maxAge: 12 * 60 * 60 * 1000,
};
