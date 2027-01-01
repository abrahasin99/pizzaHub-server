import { Router } from "express";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { getDb } from "../db/connection.js";
import { userRouter } from "./user.routes.js";
import { menuRouter, vendorMenuRouter } from "./menuItem.routes.js";
import { orderRouter } from "./order.routes.js";
import { adminMenuRouter } from "./adminMenu.routes.js";
import { paymentRouter } from "./payment.routes.js";
import { statsRouter } from "./stats.routes.js";
import { adminRouter } from "./admin.routes.js";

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

// Public menu routes (approved items only)
apiRouter.use("/menu", menuRouter);

// Vendor menu management routes (own items, all statuses)
apiRouter.use("/vendor/menu", vendorMenuRouter);

// Order routes
apiRouter.use("/orders", orderRouter);

// Admin menu routes
apiRouter.use("/admin/menu", adminMenuRouter);

// Admin oversight routes (orders + payment transactions)
apiRouter.use("/admin", adminRouter);

// Payment routes
apiRouter.use("/payments", paymentRouter);

// Dashboard stats routes (/vendor/stats, /customer/stats, /admin/stats).
// Mounted before userRouter so its "/" mount cannot shadow them.
apiRouter.use("/", statsRouter);

// Authenticated profile routes.
apiRouter.use("/", userRouter);
