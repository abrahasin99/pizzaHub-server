import { ObjectId } from "mongodb";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { getCollection } from "../db/collections.js";
import { AppError } from "../middleware/AppError.js";
import { verifyToken } from "../middleware/verifyToken.js";
import { verifyAdmin } from "../middleware/requireRole.js";

/** Menu items are stored with ObjectId _ids; route params arrive as strings. */
function parseObjectId(id) {
  return typeof id === "string" && /^[a-f\d]{24}$/i.test(id)
    ? new ObjectId(id)
    : null;
}

const MENU_STATUSES = ["pending", "approved", "rejected", "inactive"];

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

  const objectId = parseObjectId(req.params.id);
  const { status } = req.body; // "pending", "approved", "rejected", "inactive"

  if (!objectId || !status) {
    throw new AppError("Invalid menu item ID or status", 400);
  }

  if (!MENU_STATUSES.includes(status)) {
    throw new AppError(`Status must be one of: ${MENU_STATUSES.join(", ")}`, 400);
  }

  // Verify the item exists
  const item = await db.findOne({ _id: objectId });
  if (!item) {
    throw new AppError("Menu item not found", 404);
  }

  // Approving must not let a free vendor exceed 3 live items (e.g. items
  // created before the cap, or slots freed since). Premium is unlimited.
  const LIVE_STATUSES = ["approved", "active"];
  if (LIVE_STATUSES.includes(status) && !LIVE_STATUSES.includes(item.status)) {
    const users = await getCollection("users");
    const ownerId = parseObjectId(String(item.vendorId)) ?? item.vendorId;
    const owner = await users.findOne({ _id: ownerId });
    if (owner?.subscriptionPlan !== "premium") {
      const liveCount = await db.countDocuments({
        vendorId: item.vendorId,
        status: { $in: LIVE_STATUSES },
      });
      if (liveCount >= 3) {
        throw new AppError(
          "This vendor is on the free plan and already has 3 active menu items — upgrade them to Premium or deactivate an item first",
          400
        );
      }
    }
  }

  // Admins can change any item's status
  const result = await db.findOneAndUpdate(
    { _id: objectId },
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

  const objectId = parseObjectId(req.params.id);
  if (!objectId) {
    throw new AppError("Invalid menu item ID", 400);
  }

  const item = await db.findOne({ _id: objectId });
  if (!item) {
    throw new AppError("Menu item not found", 404);
  }

  await db.findOneAndDelete({ _id: objectId });

  res.json({ success: true, message: "Menu item deleted successfully" });
});