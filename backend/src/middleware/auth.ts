import { Request, Response, NextFunction } from "express";
import { SESSION_COOKIE, SessionPayload, verifySession } from "../services/sessionService";

declare global {
  namespace Express {
    interface Request {
      user?: SessionPayload;
    }
  }
}

export function requireSession(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) {
    return res.status(401).json({ error: { code: "UNAUTHENTICATED", message: "Sign in required" } });
  }
  try {
    req.user = verifySession(token);
    next();
  } catch {
    res.status(401).json({ error: { code: "UNAUTHENTICATED", message: "Session expired" } });
  }
}
