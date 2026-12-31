import { getDb } from "./connection.js";

/**
 * Lazy collection accessors.
 *
 * Collection names are declared in exactly one place so a rename can never
 * leave a typo'd string scattered across controllers. `getCollection` returns
 * the raw driver collection — callers are expected to go through the model /
 * service layer for anything that mutates data.
 */
export const COLLECTIONS = Object.freeze({
  /** Better Auth manages this collection; do not rename it. */
  users: "user",
  sessions: "session",
  accounts: "account",
  verifications: "verification",
  jwks: "jwks",
  menuItems: "menuItems",
  orders: "orders",
  transactions: "transactions",
  reviews: "reviews",
});

export async function getCollection(name) {
  const key = COLLECTIONS[name];
  if (!key) throw new Error(`Unknown collection "${name}"`);
  const db = await getDb();
  return db.collection(key);
}
