import { ObjectId } from "mongodb";
import { getCollection } from "../db/collections.js";

/**
 * Attach display joins to order documents, matching the client's Order type:
 * `item` (full menu item), `customer` (name/email/image) and `vendor`
 * (name/businessName/image/subscriptionPlan) summaries. Orders store
 * customerId/vendorId as ObjectIds and itemId as a string.
 */
export async function populateOrders(orders) {
  if (!orders.length) return orders;

  const [menuItems, users] = await Promise.all([
    getCollection("menuItems"),
    getCollection("users"),
  ]);

  const itemIds = [
    ...new Set(
      orders
        .map((o) => o.itemId)
        .filter((id) => typeof id === "string" && /^[a-f\d]{24}$/i.test(id))
        .map((id) => new ObjectId(id))
    ),
  ];
  const userIds = [
    ...new Set(
      orders
        .flatMap((o) => [o.customerId, o.vendorId])
        .filter(Boolean)
        .map((id) => (id instanceof ObjectId ? id : /^[a-f\d]{24}$/i.test(String(id)) ? new ObjectId(String(id)) : id))
    ),
  ];

  const [items, userDocs] = await Promise.all([
    itemIds.length
      ? menuItems.find({ _id: { $in: itemIds } }).toArray()
      : [],
    userIds.length ? users.find({ _id: { $in: userIds } }).toArray() : [],
  ]);

  const itemById = new Map(items.map((item) => [String(item._id), item]));
  const userById = new Map(userDocs.map((user) => [String(user._id), user]));

  const customerSummary = (user) =>
    user
      ? { _id: String(user._id), name: user.name, email: user.email, image: user.image ?? null }
      : undefined;
  const vendorSummary = (user) =>
    user
      ? {
          _id: String(user._id),
          name: user.name,
          businessName: user.businessName ?? null,
          image: user.image ?? null,
          subscriptionPlan: user.subscriptionPlan === "premium" ? "premium" : "free",
        }
      : undefined;

  return orders.map((order) => ({
    ...order,
    item: itemById.get(String(order.itemId)),
    customer: customerSummary(userById.get(String(order.customerId))),
    vendor: vendorSummary(userById.get(String(order.vendorId))),
  }));
}
