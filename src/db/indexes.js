import { getDb } from "./connection.js";

/**
 * Index bootstrap. Runs once at boot and is idempotent: an index that already
 * exists with the same key/options is a no-op, so restarting is always safe.
 *
 * A failure to create an index is logged rather than fatal — the API still
 * works, it just falls back to a collection scan. Index conflicts (same keys,
 * different options) ARE logged loudly because they indicate a schema drift.
 */

const INDEXES = {
  user: [
    { key: { role: 1, createdAt: -1 }, options: { name: "user_role_createdAt_idx" } },
    { key: { subscriptionPlan: 1 }, options: { name: "user_subscriptionPlan_idx" } },
  ],

  menuItems: [
    // Public browse: approved + newest first.
    { key: { status: 1, createdAt: -1 }, options: { name: "menuItems_status_createdAt_idx" } },
    // Vendor dashboard: one vendor's own items.
    { key: { vendorId: 1, createdAt: -1 }, options: { name: "menuItems_vendorId_createdAt_idx" } },
    // Browse filters + price sorting.
    {
      key: { status: 1, category: 1, location: 1, price: 1 },
      options: { name: "menuItems_status_category_location_price_idx" },
    },
    // Name search.
    { key: { itemName: 1 }, options: { name: "menuItems_itemName_idx" } },
  ],

  orders: [
    { key: { customerId: 1, createdAt: -1 }, options: { name: "orders_customerId_createdAt_idx" } },
    {
      key: { vendorId: 1, status: 1, createdAt: -1 },
      options: { name: "orders_vendorId_status_createdAt_idx" },
    },
    // Supports the duplicate-active-order guard.
    { key: { itemId: 1, deliveryDate: 1 }, options: { name: "orders_itemId_deliveryDate_idx" } },
    { key: { status: 1 }, options: { name: "orders_status_idx" } },
  ],

  transactions: [
    // Idempotency key: the same Stripe session must never be recorded twice.
    {
      key: { stripeSessionId: 1 },
      options: {
        name: "transactions_stripeSessionId_uidx",
        unique: true,
        partialFilterExpression: { stripeSessionId: { $type: "string" } },
      },
    },
    { key: { vendorId: 1, createdAt: -1 }, options: { name: "transactions_vendorId_createdAt_idx" } },
    { key: { status: 1 }, options: { name: "transactions_status_idx" } },
  ],
};

async function ensureIndexes() {
  const db = await getDb();

  for (const [collectionName, specs] of Object.entries(INDEXES)) {
    const collection = db.collection(collectionName);
    for (const { key, options } of specs) {
      try {
        await collection.createIndex(key, options);
      } catch (error) {
        if (error?.code === 85 || error?.code === 86) {
          // 85 = IndexOptionsConflict, 86 = IndexKeySpecsConflict
          console.error(
            `[mongo] Index conflict on "${collectionName}" (${options.name}): ${error.message}. ` +
              "Drop the conflicting index manually before restarting.",
          );
        } else if (error?.code !== 85 && error?.code !== 86) {
          console.warn(`[mongo] Could not create index "${options.name}" on "${collectionName}": ${error.message}`);
        }
      }
    }
  }

  console.log(`[mongo] Verified indexes for ${Object.keys(INDEXES).join(", ")}`);
}

export { ensureIndexes };
