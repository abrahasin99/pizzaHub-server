import { Router } from "express";
import {
  listAdminOrders,
  listAdminTransactions,
} from "../controllers/adminOrders.controller.js";
import { verifyToken } from "../middleware/verifyToken.js";
import { verifyAdmin } from "../middleware/requireRole.js";

const router = Router();

// --- Admin oversight routes (mounted at /api/admin) ---

/** GET /api/admin/orders - Admin: all orders with customer/item/vendor joins */
router.get("/orders", verifyToken, verifyAdmin, listAdminOrders);

/** GET /api/admin/transactions - Admin: all payment transactions with vendor join */
router.get("/transactions", verifyToken, verifyAdmin, listAdminTransactions);

export const adminRouter = router;
