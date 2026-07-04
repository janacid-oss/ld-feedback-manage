import { Request, Response, NextFunction } from "express";
import { timingSafeEqual } from "crypto";
import { env } from "../config/env";

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  // Buffers of different length would throw in timingSafeEqual — length itself
  // isn't secret here, so comparing it first (not timing-sensitive) is fine.
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Render's Cron Jobs have no Google-style OIDC token to verify (that was the
 * Cloud Run/Cloud Scheduler mechanism — see docs/12-deployment-gcp-cloud-run-alternative.md).
 * A shared secret compared in constant time is the equivalent protection for
 * a platform-agnostic cron trigger hitting this endpoint over HTTPS.
 */
export function requireInternalSecret(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ") || !safeEqual(header.slice("Bearer ".length), env.internalTickSecret)) {
    return res.status(401).json({ error: { code: "UNAUTHENTICATED", message: "Missing or invalid bearer token" } });
  }
  next();
}
