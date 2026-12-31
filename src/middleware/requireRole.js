import { unauthorized, forbidden } from "./AppError.js";

/** The three platform roles. Roles are never accepted from a request body. */
export const ROLES = Object.freeze({
  CUSTOMER: "customer",
  VENDOR: "vendor",
  ADMIN: "admin",
});

/**
 * Role gate. Must be registered AFTER `verifyToken`, which is what populates
 * `req.user`.
 *
 * Returns 401 if the request was never authenticated and 403 if it was
 * authenticated as the wrong role — the distinction matters to clients and to
 * anyone reading the logs.
 *
 * Usage:  router.post("/items", verifyToken, verifyVendor, handler)
 */
export function requireRole(...allowedRoles) {
  if (allowedRoles.length === 0) {
    throw new Error("requireRole() needs at least one role");
  }

  return (req, _res, next) => {
    if (!req.user) return next(unauthorized());

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        forbidden(
          `This action requires the ${allowedRoles.join(" or ")} role. Your role is "${req.user.role}".`,
        ),
      );
    }
    next();
  };
}

export const verifyCustomer = requireRole(ROLES.CUSTOMER);
export const verifyVendor = requireRole(ROLES.VENDOR);
export const verifyAdmin = requireRole(ROLES.ADMIN);
/** For endpoints a vendor OR an admin may use (e.g. moderation hand-off). */
export const verifyVendorOrAdmin = requireRole(ROLES.VENDOR, ROLES.ADMIN);
