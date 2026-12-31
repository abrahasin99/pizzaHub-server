import { test } from "node:test";
import assert from "node:assert/strict";

import { requireRole, verifyAdmin, verifyVendor, verifyCustomer } from "../src/middleware/requireRole.js";
import { assertOwnership, assertOwnerOrRole } from "../src/middleware/requireOwnership.js";

function run(middleware, req) {
  return new Promise((resolve) => {
    middleware(req, {}, (error) => resolve(error ?? null));
  });
}

const asUser = (role) => ({ user: { id: "u_1", role } });

test("requireRole() requires at least one role", () => {
  assert.throws(() => requireRole(), /at least one role/);
});

test("returns 401 when the request was never authenticated", async () => {
  const error = await run(verifyAdmin, {});
  assert.equal(error?.statusCode, 401);
});

test("returns 403 when the role does not match", async () => {
  const error = await run(verifyAdmin, asUser("customer"));
  assert.equal(error?.statusCode, 403);
  assert.match(error.message, /admin/);
});

test("passes when the role matches", async () => {
  assert.equal(await run(verifyAdmin, asUser("admin")), null);
  assert.equal(await run(verifyVendor, asUser("vendor")), null);
  assert.equal(await run(verifyCustomer, asUser("customer")), null);
});

test("requireRole accepts several allowed roles", async () => {
  const either = requireRole("vendor", "admin");
  assert.equal(await run(either, asUser("vendor")), null);
  assert.equal(await run(either, asUser("admin")), null);
  const error = await run(either, asUser("customer"));
  assert.equal(error?.statusCode, 403);
});

test("assertOwnership rejects a mismatched owner with 403", () => {
  assert.throws(
    () => assertOwnership("vendor_a", "vendor_b", "Cannot edit another vendor's item"),
    (error) => error.statusCode === 403 && /another vendor/.test(error.message),
  );
});

test("assertOwnership accepts the matching owner", () => {
  assert.equal(assertOwnership("vendor_a", "vendor_a"), true);
  // Mongo ids may be String or ObjectId-like representations.
  assert.equal(assertOwnership("6b143b1eb7d57848e86f8d9a", "6b143b1eb7d57848e86f8d9a"), true);
});

test("assertOwnership returns 404 for a missing resource", () => {
  assert.throws(
    () => assertOwnership(undefined, "vendor_a"),
    (error) => error.statusCode === 404,
  );
});

test("assertOwnership fails closed when unauthenticated", () => {
  assert.throws(
    () => assertOwnership("vendor_a", undefined),
    (error) => error.statusCode === 403,
  );
});

test("assertOwnerOrRole lets an admin through but not another vendor", () => {
  assert.equal(assertOwnerOrRole("vendor_a", { id: "x", role: "admin" }, ["admin"]), true);
  assert.throws(
    () => assertOwnerOrRole("vendor_a", { id: "vendor_b", role: "vendor" }, ["admin"]),
    (error) => error.statusCode === 403,
  );
});
