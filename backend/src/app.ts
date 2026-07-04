import path from "path";
import fs from "fs";
import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import { env } from "./config/env";
import { apiRouter } from "./routes";
import { internalRouter } from "./routes/internal";
import { errorHandler } from "./middleware/errorHandler";

export const app = express();

// CORS matters for local dev (frontend on :5173, backend on :8080 — two
// origins). In production the frontend build is served by this same app
// (see the static block below), so requests are same-origin and this
// middleware is simply a no-op there.
app.use(cors({ origin: env.frontendOrigin, credentials: true }));
app.use(cookieParser());
app.use(express.json());

app.use("/internal", internalRouter);
app.use("/api/v1", apiRouter);

app.get("/healthz", (_req, res) => res.status(200).send("ok"));

// Serving the built frontend from this same Express app (rather than a
// separate static host) is deliberate: it keeps frontend and backend on one
// origin, which is what lets the session cookie stay SameSite=Lax without
// the cross-site cookie problems flagged in docs/08-frontend-implementation.md.
// Only present when frontend/dist exists (the Docker image builds it in;
// local `npm run dev` doesn't, and that's fine — dev serves the frontend
// separately via Vite).
const frontendDist = path.resolve(__dirname, "../../frontend/dist");
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api") || req.path.startsWith("/internal") || req.path === "/healthz") return next();
    res.sendFile(path.join(frontendDist, "index.html"));
  });
}

app.use(errorHandler);
