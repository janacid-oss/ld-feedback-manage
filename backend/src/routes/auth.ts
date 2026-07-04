import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../middleware/asyncHandler";
import { requireSession } from "../middleware/auth";
import { verifyGoogleIdToken, DomainNotAllowedError } from "../integrations/google-auth/verifyIdToken";
import { upsertUser } from "../services/authService";
import { signSession, sessionCookieOptions, SESSION_COOKIE } from "../services/sessionService";

export const authRouter = Router();

const googleAuthSchema = z.object({ idToken: z.string() });

authRouter.post(
  "/google",
  asyncHandler(async (req, res) => {
    const { idToken } = googleAuthSchema.parse(req.body);
    try {
      const verified = await verifyGoogleIdToken(idToken);
      const user = await upsertUser(verified);
      const session = signSession({ userId: user.id, email: user.email, name: user.name });
      res.cookie(SESSION_COOKIE, session, sessionCookieOptions);
      res.json({ id: user.id, email: user.email, name: user.name, pictureUrl: user.pictureUrl });
    } catch (err) {
      if (err instanceof DomainNotAllowedError) {
        return res.status(403).json({ error: { code: "DOMAIN_NOT_ALLOWED", message: err.message } });
      }
      throw err;
    }
  })
);

authRouter.post("/logout", (_req, res) => {
  res.clearCookie(SESSION_COOKIE);
  res.status(204).send();
});

authRouter.get("/me", requireSession, (req, res) => {
  res.json({ id: req.user!.userId, email: req.user!.email, name: req.user!.name });
});
