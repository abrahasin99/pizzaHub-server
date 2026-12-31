import { Router } from "express";

export const apiRouter = Router();

/**
 * GET /api/health
 * Liveness probe. Replaced with a database ping once the Mongo connection
 * module lands.
 */
apiRouter.get("/health", (_req, res) => {
  res.json({ success: true, status: "ok" });
});
