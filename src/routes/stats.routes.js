import { Router } from "express";
import {
  getVendorStats,
  getCustomerStats,
  getAdminStats,
} from "../controllers/stats.controller.js";
import { verifyToken } from "../middleware/verifyToken.js";
import { verifyVendor, verifyCustomer, verifyAdmin } from "../middleware/requireRole.js";

const router = Router();

// --- Dashboard stats routes (paths the client dashboards call) ---

/** GET /api/vendor/stats - Vendor: own menu/order counts + subscription plan */
router.get("/vendor/stats", verifyToken, verifyVendor, getVendorStats);

/** GET /api/customer/stats - Customer: own order counts by status */
router.get("/customer/stats", verifyToken, verifyCustomer, getCustomerStats);

/** GET /api/admin/stats - Admin: platform-wide counts */
router.get("/admin/stats", verifyToken, verifyAdmin, getAdminStats);

export const statsRouter = router;
