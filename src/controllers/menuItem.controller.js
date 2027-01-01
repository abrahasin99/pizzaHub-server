import { ObjectId } from "mongodb";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { getCollection } from "../db/collections.js";
import { AppError } from "../middleware/AppError.js";
import { verifyToken } from "../middleware/verifyToken.js";
import { requireRole } from "../middleware/requireRole.js";

/** Menu items are stored with ObjectId _ids; route params arrive as strings. */
function parseObjectId(id) {
  return typeof id === "string" && /^[a-f\d]{24}$/i.test(id)
    ? new ObjectId(id)
    : null;
}

/** Ownership checks: stored ObjectIds never === a fresh ObjectId/string. */
function sameId(a, b) {
  return a != null && b != null && String(a) === String(b);
}

/** Client sends `images: string[]`; older callers sent a single `imageUrl`. */
function normalizeImages(body) {
  if (Array.isArray(body.images)) {
    return body.images
      .filter((url) => typeof url === "string" && url.trim())
      .map((url) => url.trim());
  }
  if (typeof body.imageUrl === "string" && body.imageUrl.trim()) {
    return [body.imageUrl.trim()];
  }
  return undefined;
}

/** Statuses a vendor may toggle between — never approval, never pending. */
const LIVE_STATUSES = ["approved", "active"];

/** Free-plan cap on published menu items (mirrors client's PLAN_LIMITS). */
const FREE_PLAN_MAX_ITEMS = 3;

/** Load a vendor's plan fail-closed (anything not "premium" is "free"). */
async function getVendorPlan(vendorId) {
  const usersCollection = await getCollection("users");
  const oid = parseObjectId(String(vendorId)) ?? vendorId;
  const vendorDoc = await usersCollection.findOne({ _id: oid });
  return vendorDoc?.subscriptionPlan === "premium" ? "premium" : "free";
}

/**
 * Guard the free-plan cap before an item becomes (or stays) live:
 * a free vendor may have at most FREE_PLAN_MAX_ITEMS live items.
 * Throws 403 when the cap is already reached.
 */
async function assertVendorWithinLimit(collection, vendorId, excludeId = null) {
  if ((await getVendorPlan(vendorId)) === "premium") return;

  const filter = {
    vendorId: parseObjectId(String(vendorId)) ?? vendorId,
    status: { $in: LIVE_STATUSES },
    ...(excludeId && { _id: { $ne: excludeId } }),
  };
  const liveCount = await collection.countDocuments(filter);
  if (liveCount >= FREE_PLAN_MAX_ITEMS) {
    throw new AppError(
      `Free plan vendors can publish a maximum of ${FREE_PLAN_MAX_ITEMS} active menu items. Upgrade to Premium for unlimited items.`,
      403
    );
  }
}

/**
 * GET /api/menu - Public: list approved + active menu items with search/filter/sort
 */
export const listMenuItems = asyncHandler(async (req, res, next) => {
  const collection = await getCollection("menuItems");

  const { search, category, location, sort, page = 1, limit = 20 } = req.query;

  // Build filter: only approved and active items
  const filter = {
    status: { $in: ["approved", "active"] },
  };

  if (search) {
    filter.itemName = { $regex: search, $options: "i" };
  }
  if (category) {
    filter.category = category;
  }
  if (location) {
    filter.location = location;
  }

  // Build sort
  let sortOption = { createdAt: -1 };
  if (sort === "price_asc") {
    sortOption = { price: 1 };
  } else if (sort === "price_desc") {
    sortOption = { price: -1 };
  }

  const skip = (Number(page) - 1) * Number(limit);

  const [items, total] = await Promise.all([
    collection.find(filter)
      .sort(sortOption)
      .skip(skip)
      .limit(Number(limit))
      .toArray(),
    collection.countDocuments(filter),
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
 * GET /api/menu/locations - Public: get unique locations
 */
export const getLocations = asyncHandler(async (_req, res, next) => {
  const collection = await getCollection("menuItems");

  // Use distinct to get unique locations
  const raw = await collection.distinct("location", {
    status: { $in: ["approved", "active"] },
  });

  const locations = [];
  for (const loc of raw) {
    if (loc != null && loc !== undefined) {
      locations.push(loc);
    }
  }

  // Sort manually without .sort() on the array-like object
  const sorted = [];
  for (const loc of locations) {
    sorted.push(loc);
  }
  sorted.sort();

  res.json({ success: true, locations: sorted });
});

/**
 * GET /api/menu/featured - Public: get at least 6 approved + active items
 */
export const getFeaturedItems = asyncHandler(async (_req, res, next) => {
  const collection = await getCollection("menuItems");

  const items = await collection
    .find({
      status: { $in: ["approved", "active"] },
    })
    .sort({ createdAt: -1 })
    .limit(6)
    .toArray();

  res.json({ success: true, items });
});

/**
 * GET /api/menu/:id - Public: get single menu item
 */
export const getMenuItemById = asyncHandler(async (req, res, next) => {
  const collection = await getCollection("menuItems");

  const objectId = parseObjectId(req.params.id);

  if (!objectId) {
    throw new AppError("Invalid menu item ID", 404);
  }

  const item = await collection.findOne({ _id: objectId });

  if (!item) {
    throw new AppError("Menu item not found", 404);
  }

  if (!LIVE_STATUSES.includes(item.status)) {
    throw new AppError("Menu item not available", 404);
  }

  res.json({ success: true, item });
});

/**
 * GET /api/vendor/menu - Vendor: list own menu items (all statuses)
 */
export const listVendorMenuItems = asyncHandler(async (req, res) => {
  const collection = await getCollection("menuItems");
  const { page = 1, limit = 20 } = req.query;

  const filter = { vendorId: req.user.id };
  const skip = (Number(page) - 1) * Number(limit);

  const [items, total] = await Promise.all([
    collection
      .find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(Number(limit))
      .toArray(),
    collection.countDocuments(filter),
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
 * POST /api/vendor/menu - Vendor: create new menu item
 */
export const createMenuItem = asyncHandler(async (req, res, next) => {
  const collection = await getCollection("menuItems");

  const user = req.user;
  if (!user || user.role !== "vendor") {
    throw new AppError("Only vendors can add menu items", 403);
  }

  const { itemName, category, description, price, location } = req.body;
  const images = normalizeImages(req.body) ?? [];

  if (!itemName || !category || price == null || !location) {
    throw new AppError("Missing required fields: itemName, category, price, location", 400);
  }

  if (typeof price !== "number" || price <= 0) {
    throw new AppError("Price must be a positive number", 400);
  }

  // Free-plan cap: pending items reserve a slot too, so a vendor cannot
  // create unlimited pendings and have them all approved later.
  if ((await getVendorPlan(user.id)) === "free") {
    const existingCount = await collection.countDocuments({
      vendorId: user.id,
      status: { $in: ["pending", "approved", "active"] },
    });

    if (existingCount >= FREE_PLAN_MAX_ITEMS) {
      throw new AppError(
        `Free plan vendors can publish a maximum of ${FREE_PLAN_MAX_ITEMS} menu items (pending + active). Upgrade to Premium for unlimited items.`,
        403
      );
    }
  }

  const newItem = {
    vendorId: user.id,
    itemName,
    category,
    description: description || "",
    price,
    location,
    images,
    // Always starts as "pending" — only an admin can approve it (which is
    // what makes it appear in the public menu). Never trust a client status.
    status: "pending",
    createdAt: new Date(),
  };

  const result = await collection.insertOne(newItem);

  res.status(201).json({
    success: true,
    item: { _id: result.insertedId, ...newItem },
  });
});

/**
 * PUT /api/vendor/menu/:id - Vendor: update menu item
 */
export const updateMenuItem = asyncHandler(async (req, res, next) => {
  const collection = await getCollection("menuItems");

  const objectId = parseObjectId(req.params.id);
  if (!objectId) {
    throw new AppError("Invalid menu item ID", 400);
  }

  const item = await collection.findOne({ _id: objectId });
  if (!item) {
    throw new AppError("Menu item not found", 404);
  }
  if (!sameId(item.vendorId, req.user.id)) {
    throw new AppError("Not authorized to modify another vendor's item", 403);
  }

  // NOTE: `status` is deliberately not updatable here — vendors must not be
  // able to approve their own items. Approval is admin-only; visibility
  // toggling of already-approved items goes through PATCH /:id/status.
  const { itemName, category, description, price, location } = req.body;
  const images = normalizeImages(req.body);

  if (
    itemName === undefined &&
    category === undefined &&
    description === undefined &&
    price === undefined &&
    location === undefined &&
    images === undefined
  ) {
    throw new AppError("No fields to update", 400);
  }

  if (price !== undefined && (typeof price !== "number" || price <= 0)) {
    throw new AppError("Price must be a positive number", 400);
  }

  const update = {
    ...(itemName !== undefined && { itemName }),
    ...(category !== undefined && { category }),
    ...(description !== undefined && { description }),
    ...(price !== undefined && { price }),
    ...(location !== undefined && { location }),
    ...(images !== undefined && { images }),
    updatedAt: new Date(),
  };

  const result = await collection.findOneAndUpdate(
    { _id: objectId },
    { $set: update },
    { returnDocument: "after" }
  );

  res.json({ success: true, item: result });
});

/**
 * DELETE /api/vendor/menu/:id - Vendor: delete menu item
 */
export const deleteMenuItem = asyncHandler(async (req, res, next) => {
  const collection = await getCollection("menuItems");

  const objectId = parseObjectId(req.params.id);
  if (!objectId) {
    throw new AppError("Invalid menu item ID", 400);
  }

  const item = await collection.findOne({ _id: objectId });
  if (!item) {
    throw new AppError("Menu item not found", 404);
  }
  if (!sameId(item.vendorId, req.user.id)) {
    throw new AppError("Not authorized to delete another vendor's item", 403);
  }

  await collection.findOneAndDelete({ _id: objectId });

  res.json({ success: true, message: "Menu item deleted successfully" });
});

/**
 * PATCH /api/vendor/menu/:id/status - Vendor: toggle item status (approved/inactive)
 */
export const toggleMenuItemStatus = asyncHandler(async (req, res, next) => {
  const collection = await getCollection("menuItems");

  const objectId = parseObjectId(req.params.id);
  if (!objectId) {
    throw new AppError("Invalid menu item ID", 400);
  }

  const item = await collection.findOne({ _id: objectId });
  if (!item) {
    throw new AppError("Menu item not found", 404);
  }

  if (!sameId(item.vendorId, req.user.id) && req.user.role !== "admin") {
    throw new AppError("Not authorized to change this item's status", 403);
  }

  // Vendors may only show/hide items an admin has already approved. Toggling
  // a pending/rejected item must never approve it.
  const isLive = LIVE_STATUSES.includes(item.status);
  if (!isLive && item.status !== "inactive") {
    throw new AppError(
      "Only approved items can be shown or hidden — this item is awaiting admin review",
      400
    );
  }

  const requested = req.body?.status;
  if (requested !== undefined && !["approved", "inactive"].includes(requested)) {
    throw new AppError("Vendors can only set status to 'approved' or 'inactive'", 400);
  }
  const newStatus = requested ?? (isLive ? "inactive" : "approved");

  // Re-showing a hidden item must respect the owner's free-plan cap.
  if (LIVE_STATUSES.includes(newStatus)) {
    await assertVendorWithinLimit(collection, item.vendorId, objectId);
  }

  const result = await collection.findOneAndUpdate(
    { _id: objectId },
    { $set: { status: newStatus, updatedAt: new Date() } },
    { returnDocument: "after" }
  );

  res.json({ success: true, item: result });
});