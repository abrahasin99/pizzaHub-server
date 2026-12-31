import { forbidden, notFoundError } from "./AppError.js";

/**
 * Resource-level ownership guard (IDOR protection).
 *
 * Role checks alone are not enough: a vendor must not be able to edit another
 * vendor's menu item, and a customer must not be able to read or cancel
 * someone else's order. Call this AFTER loading the resource and BEFORE
 * mutating it.
 *
 * String comparison because Mongo `_id` values arrive as strings from the JWT
 * `sub` and from the driver.
 *
 * @param {string} resourceOwnerId - the owner id stored on the document
 * @param {string} authenticatedUserId - req.user.id
 * @param {string} message - 403 message shown to the caller
 * @returns {true}
 * @throws {AppError} 404 when the resource is missing, 403 when not owned
 */
export function assertOwnership(resourceOwnerId, authenticatedUserId, message) {
  if (!resourceOwnerId) throw notFoundError("Resource not found.");
  if (!authenticatedUserId) throw forbidden("Authentication required.");
  if (String(resourceOwnerId) !== String(authenticatedUserId)) {
    throw forbidden(message ?? "You do not have access to this resource.");
  }
  return true;
}

/** Asserts the caller is the owner OR has one of the given roles. */
export function assertOwnerOrRole(resourceOwnerId, user, roles = [], message) {
  if (roles.includes(user?.role)) return true;
  return assertOwnership(resourceOwnerId, user?.id, message);
}
