import { Router } from "express";
import {
  createOrder,
  getMyOrders,
  getVendorOrders,
  setOrderStatus,
  cancelOrder,
} from "../controllers/order.controller.js";
import { verifyToken } from "../middleware/verifyToken.js";
import { requireRole } from "../middleware/requireRole.js";

const router = Router();

// --- Customer routes ---

/** POST /api/orders - Customer: place a new order */
router.post("/", verifyToken, createOrder);

/** GET /api/orders/mine - Customer: view own orders */
router.get("/mine", verifyToken, getMyOrders);

/** PATCH /api/orders/:id/cancel - Customer: cancel own pending order */
router.patch(
  "/:id/cancel",
  verifyToken,
  cancelOrder
);

// --- Vendor routes ---

/** GET /api/orders/vendor - Vendor: view orders for own menu items */
router.get("/vendor", verifyToken, getVendorOrders);

/** PATCH /api/orders/:id/status - Vendor: accept or reject pending order */
router.patch(
  "/:id/status",
  verifyToken,
  requireRole("vendor"),
  setOrderStatus
);

export const orderRouter = router;