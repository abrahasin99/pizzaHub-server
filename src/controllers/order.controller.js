import { ObjectId } from "mongodb";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { getCollection } from "../db/collections.js";
import { AppError } from "../middleware/AppError.js";
import { verifyToken } from "../middleware/verifyToken.js";
import { populateOrders } from "../utils/populateOrders.js";

/** Documents are stored with ObjectId _ids; ids from requests arrive as strings. */
function parseObjectId(id) {
  return typeof id === "string" && /^[a-f\d]{24}$/i.test(id)
    ? new ObjectId(id)
    : null;
}

/** Ownership checks: stored ObjectIds never === a fresh ObjectId/string. */
function sameId(a, b) {
  return a != null && b != null && String(a) === String(b);
}

/**
 * POST /api/orders - Customer: place a new order
 * Server derives vendorId, itemId, price, customerId from the menu item and auth
 */
export const createOrder = asyncHandler(async (req, res, next) => {
  const db = await getCollection("orders");

  // Verify customer authentication
  const user = req.user;
  if (!user || user.role !== "customer") {
    throw new AppError("Only customers can place orders", 403);
  }

  const {
    itemId,
    deliveryDate,
    deliveryAddress,
    message,
  } = req.body;

  if (!itemId || !deliveryDate || !deliveryAddress) {
    throw new AppError("Missing required fields: itemId, deliveryDate, deliveryAddress", 400);
  }

  if (!/^[a-f\d]{24}$/i.test(itemId)) {
    throw new AppError("Invalid menu item ID", 400);
  }

  // Verify the menu item exists, is approved/active, and belongs to the vendor
  const menuItemsDb = await getCollection("menuItems");
  const menuItem = await menuItemsDb.findOne({ _id: new ObjectId(itemId) });

  if (!menuItem) {
    throw new AppError("Menu item not found", 404);
  }

  // Only approved and active items can be ordered
  if (!["approved", "active"].includes(menuItem.status)) {
    throw new AppError("This menu item is not available for ordering", 400);
  }

  // Vendors cannot order their own items
  if (sameId(menuItem.vendorId, user.id)) {
    throw new AppError("Vendors cannot order their own items", 403);
  }

  // Check for duplicate active orders for the same item and delivery date
  const existingOrder = await db.findOne({
    itemId,
    deliveryDate,
    customerId: user.id,
    status: { $in: ["pending", "accepted"] },
  });

  if (existingOrder) {
    throw new AppError(
      "You already have a pending or accepted order for this item on this delivery date.",
      409
    );
  }

  const newOrder = {
    itemId,
    vendorId: menuItem.vendorId,
    customerId: user.id,
    deliveryDate,
    deliveryAddress,
    message: message || "",
    status: "pending",
    createdAt: new Date(),
  };

  const result = await db.insertOne(newOrder);

  res.status(201).json({
    success: true,
    order: { _id: result.insertedId, ...newOrder },
  });
});

/**
 * GET /api/orders/mine - Customer: view own orders
 */
export const getMyOrders = asyncHandler(async (req, res, next) => {
  const db = await getCollection("orders");

  const user = req.user;
  if (!user || user.role !== "customer") {
    throw new AppError("Only customers can view their orders", 403);
  }

  const rawOrders = await db
    .find({ customerId: user.id })
    .sort({ createdAt: -1 })
    .toArray();

  res.json({ success: true, orders: await populateOrders(rawOrders) });
});

/**
 * GET /api/orders/vendor - Vendor: view orders for own menu items
 */
export const getVendorOrders = asyncHandler(async (req, res, next) => {
  const db = await getCollection("orders");

  const user = req.user;
  if (!user || user.role !== "vendor") {
    throw new AppError("Only vendors can view their orders", 403);
  }

  const rawOrders = await db
    .find({ vendorId: user.id })
    .sort({ createdAt: -1 })
    .toArray();

  res.json({ success: true, orders: await populateOrders(rawOrders) });
});

/**
 * PATCH /api/orders/:id/status - Vendor: accept or reject pending order
 */
export const setOrderStatus = asyncHandler(async (req, res, next) => {
  const db = await getCollection("orders");

  const { id } = req.params;
  const { status } = req.body; // "accepted" or "rejected"

  if (!id || !status || (status !== "accepted" && status !== "rejected")) {
    throw new AppError("Invalid order ID or status. Must be 'accepted' or 'rejected'", 400);
  }

  const objectId = parseObjectId(id);
  if (!objectId) {
    throw new AppError("Invalid order ID", 400);
  }

  // Verify ownership - vendor can only modify their own orders
  const order = await db.findOne({ _id: objectId });
  if (!order) {
    throw new AppError("Order not found", 404);
  }
  if (!sameId(order.vendorId, req.user.id)) {
    throw new AppError("Not authorized to modify another vendor's order", 403);
  }

  // Only pending orders can be accepted or rejected
  if (order.status !== "pending") {
    throw new AppError(
      `Order is already ${order.status}. Only pending orders can be accepted or rejected.`,
      400
    );
  }

  const result = await db.findOneAndUpdate(
    { _id: objectId },
    { $set: { status, updatedAt: new Date() } },
    { returnDocument: "after" }
  );

  res.json({ success: true, order: result });
});

/**
 * PATCH /api/orders/:id/cancel - Customer: cancel own pending order
 */
export const cancelOrder = asyncHandler(async (req, res, next) => {
  const db = await getCollection("orders");

  const { id } = req.params;

  if (!id || !/^[a-f\d]{24}$/i.test(id)) {
    throw new AppError("Invalid order ID", 400);
  }

  // Verify customer authentication
  const user = req.user;
  if (!user || user.role !== "customer") {
    throw new AppError("Only customers can cancel orders", 403);
  }

  const objectId = new ObjectId(id);

  // Find the order
  const order = await db.findOne({ _id: objectId });
  if (!order) {
    throw new AppError("Order not found", 404);
  }

  // Customers can only cancel their own orders
  if (!sameId(order.customerId, user.id)) {
    throw new AppError("You can only cancel your own orders", 403);
  }

  // Only pending orders can be cancelled
  if (order.status !== "pending") {
    throw new AppError(
      `Order is already ${order.status}. Only pending orders can be cancelled.`,
      400
    );
  }

  const result = await db.findOneAndUpdate(
    { _id: objectId },
    { $set: { status: "cancelled", updatedAt: new Date() } },
    { returnDocument: "after" }
  );

  res.json({ success: true, order: result });
});