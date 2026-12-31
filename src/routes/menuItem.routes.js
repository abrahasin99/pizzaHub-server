import { Router } from "express";
import {
  listMenuItems,
  getLocations,
  getFeaturedItems,
  getMenuItemById,
  createMenuItem,
  updateMenuItem,
  deleteMenuItem,
  toggleMenuItemStatus,
} from "../controllers/menuItem.controller.js";
import { verifyToken } from "../middleware/verifyToken.js";
import { requireRole } from "../middleware/requireRole.js";

const router = Router();

// --- Public routes ---

/** GET /api/menu - List approved + active items with search/filter/sort */
router.get("/", listMenuItems);

/** GET /api/menu/locations - Get unique locations for filter */
router.get("/locations", getLocations);

/** GET /api/menu/featured - Get featured items for homepage */
router.get("/featured", getFeaturedItems);

/** GET /api/menu/:id - Single menu item detail */
router.get("/:id", getMenuItemById);

// --- Vendor protected routes ---

/** POST /api/vendor/menu - Create new menu item (vendor only) */
router.post("/", verifyToken, requireRole("vendor"), createMenuItem);

/** PUT /api/vendor/menu/:id - Update menu item (vendor only) */
router.put("/:id", verifyToken, requireRole("vendor"), updateMenuItem);

/** DELETE /api/vendor/menu/:id - Delete menu item (vendor only) */
router.delete("/:id", verifyToken, requireRole("vendor"), deleteMenuItem);

/** PATCH /api/vendor/menu/:id/status - Toggle item status (vendor only) */
router.patch(
  "/:id/status",
  verifyToken,
  requireRole("vendor"),
  toggleMenuItemStatus
);

export const menuItemRouter = router;