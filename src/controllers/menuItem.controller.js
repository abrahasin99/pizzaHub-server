import { asyncHandler } from "../middleware/asyncHandler.js";
import { getCollection } from "../db/collections.js";
import { AppError } from "../middleware/AppError.js";
import { verifyToken } from "../middleware/verifyToken.js";
import { requireRole } from "../middleware/requireRole.js";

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

  const { id } = req.params;

  if (!/^[a-f\d]{24}$/i.test(id)) {
    throw new AppError("Invalid menu item ID", 404);
  }

  const item = await collection.findOne({ _id: id });

  if (!item) {
    throw new AppError("Menu item not found", 404);
  }

  if (!["approved", "active"].includes(item.status)) {
    throw new AppError("Menu item not available", 404);
  }

  res.json({ success: true, item });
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

  const {
    itemName,
    category,
    description,
    price,
    location,
    imageUrl,
  } = req.body;

  if (!itemName || !category || price == null || !location) {
    throw new AppError("Missing required fields: itemName, category, price, location", 400);
  }

  if (typeof price !== "number" || price <= 0) {
    throw new AppError("Price must be a positive number", 400);
  }

  // Check subscription limits for free vendors
  const usersCollection = await getCollection("users");
  const vendorDoc = await usersCollection.findOne({ _id: user.id });

  if (vendorDoc && vendorDoc.subscriptionPlan === "free") {
    const existingCount = await collection.countDocuments({
      vendorId: user.id,
      status: { $in: ["approved", "active"] },
    });

    if (existingCount >= 3) {
      throw new AppError(
        "Free plan vendors can have maximum 3 active menu items. Upgrade to Premium for unlimited items.",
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
    images: imageUrl ? [imageUrl] : [],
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

  const { id } = req.params;

  if (!/^[a-f\d]{24}$/i.test(id)) {
    throw new AppError("Invalid menu item ID", 400);
  }

  const item = await collection.findOne({ _id: id });
  if (!item) {
    throw new AppError("Menu item not found", 404);
  }
  if (item.vendorId !== req.user.id) {
    throw new AppError("Not authorized to modify another vendor's item", 403);
  }

  const {
    itemName,
    category,
    description,
    price,
    location,
    status,
  } = req.body;

  if (
    itemName === undefined &&
    category === undefined &&
    description === undefined &&
    price === undefined &&
    location === undefined &&
    status === undefined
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
    ...(status !== undefined && { status }),
    updatedAt: new Date(),
  };

  const result = await collection.findOneAndUpdate(
    { _id: id },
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

  const { id } = req.params;

  if (!/^[a-f\d]{24}$/i.test(id)) {
    throw new AppError("Invalid menu item ID", 400);
  }

  const item = await collection.findOne({ _id: id });
  if (!item) {
    throw new AppError("Menu item not found", 404);
  }
  if (item.vendorId !== req.user.id) {
    throw new AppError("Not authorized to delete another vendor's item", 403);
  }

  await collection.findOneAndDelete({ _id: id });

  res.json({ success: true, message: "Menu item deleted successfully" });
});

/**
 * PATCH /api/vendor/menu/:id/status - Vendor: toggle item status (approved/inactive)
 */
export const toggleMenuItemStatus = asyncHandler(async (req, res, next) => {
  const collection = await getCollection("menuItems");

  const { id } = req.params;

  if (!/^[a-f\d]{24}$/i.test(id)) {
    throw new AppError("Invalid menu item ID", 400);
  }

  const item = await collection.findOne({ _id: id });
  if (!item) {
    throw new AppError("Menu item not found", 404);
  }

  if (item.vendorId !== req.user.id && req.user.role !== "admin") {
    throw new AppError("Not authorized to change this item's status", 403);
  }

  const newStatus = item.status === "approved" ? "inactive" : "approved";

  const result = await collection.findOneAndUpdate(
    { _id: id },
    { $set: { status: newStatus, updatedAt: new Date() } },
    { returnDocument: "after" }
  );

  res.json({ success: true, item: result });
});