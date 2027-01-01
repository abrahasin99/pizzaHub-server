import { asyncHandler } from "../middleware/asyncHandler.js";
import { getCollection } from "../db/collections.js";

/** Order statuses used across the platform (see order.controller.js). */
const ORDER_STATUSES = ["pending", "accepted", "rejected", "cancelled"];

/**
 * GET /api/vendor/stats - Vendor: headline counts for the vendor dashboard.
 * Matches VendorStats in the client's lib/types.ts.
 */
export const getVendorStats = asyncHandler(async (req, res) => {
  const menuItems = await getCollection("menuItems");
  const orders = await getCollection("orders");
  const vendorId = req.user.id;

  const [
    totalMenuItems,
    activeMenuItems,
    pendingMenuItems,
    pendingOrders,
    acceptedOrders,
  ] = await Promise.all([
    menuItems.countDocuments({ vendorId }),
    // "active" is the live/visible set the rest of the server counts (see
    // the free-plan limit in menuItem.controller.js).
    menuItems.countDocuments({ vendorId, status: { $in: ["approved", "active"] } }),
    menuItems.countDocuments({ vendorId, status: "pending" }),
    orders.countDocuments({ vendorId, status: "pending" }),
    orders.countDocuments({ vendorId, status: "accepted" }),
  ]);

  res.json({
    totalMenuItems,
    activeMenuItems,
    pendingMenuItems,
    pendingOrders,
    acceptedOrders,
    // req.user.subscriptionPlan is reloaded from MongoDB on every request
    // by verifyToken, so it is authoritative here.
    subscriptionPlan: req.user.subscriptionPlan,
  });
});

/**
 * GET /api/customer/stats - Customer: own order counts by status.
 * Matches CustomerStats in the client's lib/types.ts.
 */
export const getCustomerStats = asyncHandler(async (req, res) => {
  const orders = await getCollection("orders");
  const customerId = req.user.id;

  const [totalOrders, ...byStatus] = await Promise.all([
    orders.countDocuments({ customerId }),
    ...ORDER_STATUSES.map((status) =>
      orders.countDocuments({ customerId, status })
    ),
  ]);

  res.json({
    totalOrders,
    pendingOrders: byStatus[0],
    acceptedOrders: byStatus[1],
    rejectedOrders: byStatus[2],
    cancelledOrders: byStatus[3],
  });
});

/**
 * GET /api/admin/stats - Admin: platform-wide counts.
 * Matches AdminStats in the client's lib/types.ts.
 */
export const getAdminStats = asyncHandler(async (req, res) => {
  const users = await getCollection("users");
  const menuItems = await getCollection("menuItems");
  const orders = await getCollection("orders");
  const transactions = await getCollection("transactions");

  const [
    totalUsers,
    totalVendors,
    totalCustomers,
    totalMenuItems,
    pendingMenuItems,
    totalTransactions,
    revenueResult,
    ordersByStatusResult,
  ] = await Promise.all([
    users.countDocuments({}),
    users.countDocuments({ role: "vendor" }),
    users.countDocuments({ role: "customer" }),
    menuItems.countDocuments({}),
    menuItems.countDocuments({ status: "pending" }),
    transactions.countDocuments({}),
    // Revenue = money actually collected, i.e. succeeded transactions only.
    transactions
      .aggregate([
        { $match: { status: "succeeded" } },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ])
      .toArray(),
    orders
      .aggregate([
        { $group: { _id: "$status", count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ])
      .toArray(),
  ]);

  // Always report every known status (0 when none), plus any others present.
  const countsByStatus = new Map(
    ordersByStatusResult.map((row) => [row._id, row.count])
  );
  const ordersByStatus = [
    ...ORDER_STATUSES.map((status) => ({
      status,
      count: countsByStatus.get(status) ?? 0,
    })),
    ...ordersByStatusResult
      .filter((row) => !ORDER_STATUSES.includes(row._id))
      .map((row) => ({ status: row._id, count: row.count })),
  ];

  res.json({
    totalUsers,
    totalVendors,
    totalCustomers,
    totalMenuItems,
    pendingMenuItems,
    totalTransactions,
    totalOrders: ordersByStatusResult.reduce((sum, row) => sum + row.count, 0),
    revenue: revenueResult[0]?.total ?? 0,
    ordersByStatus,
  });
});
