import { asyncHandler } from "../middleware/asyncHandler.js";
import { getCollection } from "../db/collections.js";
import { AppError } from "../middleware/AppError.js";
import { verifyToken } from "../middleware/verifyToken.js";
import { verifyAdmin } from "../middleware/requireRole.js";

/**
 * GET /api/admin/menu - Admin: list all menu items with filtering
 */
export const listAdminMenu = asyncHandler(async (req, res, next) => {
  const db = await getCollection("menuItems");

  const { search, category, location, status, page = 1, limit = 20 } = req.query;

  // Build filter
  const filter = {};

  if (search) {
    filter.itemName = { $regex: search, $options: "i" };
  }
  if (category) {
    filter.category = category;
  }
  if (location) {
    filter.location = location;
  }
  if (status) {
    filter.status = status;
  }

  const skip = (Number(page) - 1) * Number(limit);

  const [items, total] = await Promise.all([
    db.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(Number(limit))
      .toArray(),
    db.countDocuments(filter),
  ]);

  res.json({
    success: true,
    items,
    total,
    page: Number(page),
    pages: Math.ceil(total / Number(limit)),
  });
});

/**
 * PATCH /api/admin/menu/:id/status - Admin: approve/reject/change status
 */
export const setMenuItemStatus = asyncHandler(async (req, res, next) => {
  const db = await getCollection("menuItems");

  const { id } = req.params;
  const { status } = req.body; // "pending", "approved", "rejected", "inactive"

  if (!id || !status) {
    throw new AppError("Invalid menu item ID or status", 400);
  }

  if (!/^[a-f\d]{24}$/i.test(id)) {
    throw new AppError("Invalid menu item ID", 400);
  }

  // Verify the item exists
  const item = await db.findOne({ _id: id });
  if (!item) {
    throw new AppError("Menu item not found", 404);
  }

  // Admins can change any item's status
  const result = await db.findOneAndUpdate(
    { _id: id },
    { $set: { status, updatedAt: new Date() } },
    { returnDocument: "after" }
  );

  res.json({ success: true, item: result });
});

/**
 * DELETE /api/admin/menu/:id - Admin: delete menu item
 */
export const deleteAdminMenuItem = asyncHandler(async (req, res, next) => {
  const db = await getCollection("menuItems");

  const { id } = req.params;

  if (!/^[a-f\d]{24}$/i.test(id)) {
    throw new AppError("Invalid menu item ID", 400);
  }

  const item = await db.findOne({ _id: id });
  if (!item) {
    throw new AppError("Menu item not found", 404);
  }

  await db.findOneAndDelete({ _id: id });

  res.json({ success: true, message: "Menu item deleted successfully" });
});