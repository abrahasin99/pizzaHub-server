import { Router } from "express";
import {
  listMenuItems,
  getLocations,
  getFeaturedItems,
  getMenuItemById,
  listVendorMenuItems,
  createMenuItem,
  updateMenuItem,
  deleteMenuItem,
  toggleMenuItemStatus,
} from "../controllers/menuItem.controller.js";
import { verifyToken } from "../middleware/verifyToken.js";
import { requireRole } from "../middleware/requireRole.js";

/** Public menu routes — mounted at /api/menu. Only approved items are exposed. */
export const menuRouter = Router();

/** GET /api/menu - List approved + active items with search/filter/sort */
menuRouter.get("/", listMenuItems);

/** GET /api/menu/locations - Get unique locations for filter */
menuRouter.get("/locations", getLocations);

/** GET /api/menu/featured - Get featured items for homepage */
menuRouter.get("/featured", getFeaturedItems);

/** GET /api/menu/:id - Single menu item detail */
menuRouter.get("/:id", getMenuItemById);

/** Vendor menu routes — mounted at /api/vendor/menu (vendor role required). */
export const vendorMenuRouter = Router();

/** GET /api/vendor/menu - Vendor: list own menu items (all statuses) */
vendorMenuRouter.get("/", verifyToken, requireRole("vendor"), listVendorMenuItems);

/** POST /api/vendor/menu - Vendor: create new menu item (starts as pending) */
vendorMenuRouter.post("/", verifyToken, requireRole("vendor"), createMenuItem);

/** PUT /api/vendor/menu/:id - Vendor: update own menu item */
vendorMenuRouter.put("/:id", verifyToken, requireRole("vendor"), updateMenuItem);

/** DELETE /api/vendor/menu/:id - Vendor: delete own menu item */
vendorMenuRouter.delete("/:id", verifyToken, requireRole("vendor"), deleteMenuItem);

/** PATCH /api/vendor/menu/:id/status - Vendor: show/hide own approved item */
vendorMenuRouter.patch(
  "/:id/status",
  verifyToken,
  requireRole("vendor"),
  toggleMenuItemStatus
);
