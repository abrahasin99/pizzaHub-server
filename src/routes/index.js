import { Router } from "express";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { getDb } from "../db/connection.js";
import { userRouter } from "./user.routes.js";

export const apiRouter = Router();

/**
 * GET /api/health
 * Liveness + database reachability. Used by uptime checks and to confirm the
 * Mongo connection is alive without exposing any data.
 */
apiRouter.get(
  "/health",
  asyncHandler(async (_req, res) => {
    const db = await getDb();
    await db.command({ ping: 1 });
    res.json({ success: true, status: "ok", database: db.databaseName });
  }),
);

// Authenticated profile routes.
apiRouter.use("/", userRouter);
