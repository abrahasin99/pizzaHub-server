import { Router } from "express";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { getDb } from "../db/connection.js";
import { userRouter } from "./user.routes.js";
import { menuItemRouter } from "./menuItem.routes.js";
import { orderRouter } from "./order.routes.js";
import { adminMenuRouter } from "./adminMenu.routes.js";
import { paymentRouter } from "./payment.routes.js";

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

// Menu item routes
apiRouter.use("/menu", menuItemRouter);

// Order routes
apiRouter.use("/orders", orderRouter);

// Admin menu routes
apiRouter.use("/admin/menu", adminMenuRouter);

// Payment routes
apiRouter.use("/payments", paymentRouter);

// Authenticated profile routes.
apiRouter.use("/", userRouter);
