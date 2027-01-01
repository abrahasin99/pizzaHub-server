import { ObjectId } from "mongodb";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { getCollection } from "../db/collections.js";
import { populateOrders } from "../utils/populateOrders.js";

/**
 * GET /api/admin/orders - Admin: every order with customer/item/vendor joins
 * so an admin can see who ordered what, from whom.
 */
export const listAdminOrders = asyncHandler(async (_req, res) => {
  const orders = await getCollection("orders");
  const rawOrders = await orders.find({}).sort({ createdAt: -1 }).toArray();

  res.json({ success: true, orders: await populateOrders(rawOrders) });
});

/**
 * GET /api/admin/transactions - Admin: Stripe payment transactions
 * (e.g. Premium upgrades) with the purchasing vendor joined.
 */
export const listAdminTransactions = asyncHandler(async (_req, res) => {
  const transactions = await getCollection("transactions");
  const users = await getCollection("users");

  const rawTransactions = await transactions
    .find({})
    .sort({ createdAt: -1 })
    .toArray();

  const vendorIds = [
    ...new Set(
      rawTransactions
        .map((t) => t.vendorId)
        .filter((id) => typeof id === "string" && /^[a-f\d]{24}$/i.test(id))
        .map((id) => new ObjectId(id))
    ),
  ];
  const vendorDocs = vendorIds.length
    ? await users.find({ _id: { $in: vendorIds } }).toArray()
    : [];
  const vendorById = new Map(vendorDocs.map((u) => [String(u._id), u]));

  const items = rawTransactions.map((tx) => {
    const vendor = vendorById.get(String(tx.vendorId));
    return {
      ...tx,
      vendor: vendor
        ? {
            _id: String(vendor._id),
            name: vendor.name,
            businessName: vendor.businessName ?? null,
            image: vendor.image ?? null,
            subscriptionPlan:
              vendor.subscriptionPlan === "premium" ? "premium" : "free",
          }
        : undefined,
    };
  });

  res.json({ success: true, items, total: items.length });
});
