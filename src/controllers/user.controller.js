import { asyncHandler } from "../middleware/asyncHandler.js";
import { getCollection } from "../db/collections.js";
import { AppError } from "../middleware/AppError.js";

/**
 * Shape a raw Better Auth user document the same way verifyToken does:
 * role/subscription fail closed, ids exposed as strings.
 */
function shapeUser(doc) {
  return {
    id: String(doc._id),
    name: doc.name,
    email: doc.email,
    image: doc.image ?? null,
    emailVerified: Boolean(doc.emailVerified),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt ?? null,
    role: doc.role === "admin" || doc.role === "vendor" ? doc.role : "customer",
    businessName: doc.businessName ?? null,
    subscriptionPlan: doc.subscriptionPlan === "premium" ? "premium" : "free",
    subscriptionExpiresAt: doc.subscriptionExpiresAt ?? null,
    isBlocked: Boolean(doc.isBlocked),
  };
}

/**
 * GET /api/me
 * Returns the authenticated user as loaded from MongoDB by `verifyToken`.
 * The role/subscription values here are read fresh from the database on every
 * request, never from the token payload.
 */
export const getMe = asyncHandler(async (req, res) => {
  res.json({ success: true, user: req.user });
});

/**
 * PATCH /api/profile
 * Update own profile. Only name, image and businessName are writable —
 * role, subscription and blocked status can never be self-assigned.
 */
export const updateProfile = asyncHandler(async (req, res) => {
  const body = req.body ?? {};
  const update = {};

  if (body.name !== undefined) {
    if (typeof body.name !== "string" || body.name.trim().length < 2) {
      throw new AppError("Name must be at least 2 characters", 400);
    }
    update.name = body.name.trim();
  }

  if (body.image !== undefined) {
    if (body.image !== null && typeof body.image !== "string") {
      throw new AppError("Image must be a URL string", 400);
    }
    const image = typeof body.image === "string" ? body.image.trim() : "";
    update.image = image || null;
  }

  if (body.businessName !== undefined) {
    if (body.businessName !== null && typeof body.businessName !== "string") {
      throw new AppError("Business name must be a string", 400);
    }
    const businessName =
      typeof body.businessName === "string" ? body.businessName.trim() : "";
    update.businessName = businessName || null;
  }

  if (Object.keys(update).length === 0) {
    throw new AppError(
      "No updatable fields provided (allowed: name, image, businessName)",
      400
    );
  }

  const users = await getCollection("users");
  const updated = await users.findOneAndUpdate(
    { _id: req.user.id },
    { $set: { ...update, updatedAt: new Date() } },
    { returnDocument: "after" }
  );

  if (!updated) {
    throw new AppError("This account no longer exists", 404);
  }

  res.json({ success: true, user: shapeUser(updated) });
});
