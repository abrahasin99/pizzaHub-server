import { Router } from "express";
import {
  listAdminMenu,
  setMenuItemStatus,
  deleteAdminMenuItem,
} from "../controllers/adminMenu.controller.js";
import { verifyToken } from "../middleware/verifyToken.js";
import { verifyAdmin } from "../middleware/requireRole.js";

const router = Router();

// --- Admin routes ---

/** GET /api/admin/menu - Admin: list all menu items with filtering */
router.get("/", verifyToken, verifyAdmin, listAdminMenu);

/** PATCH /api/admin/menu/:id/status - Admin: approve/reject/change status */
router.patch(
  "/:id/status",
  verifyToken,
  verifyAdmin,
  setMenuItemStatus
);

/** DELETE /api/admin/menu/:id - Admin: delete menu item */
router.delete("/:id", verifyToken, verifyAdmin, deleteAdminMenuItem);

export const adminMenuRouter = router;