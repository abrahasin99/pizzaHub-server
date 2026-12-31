import { asyncHandler } from "../middleware/asyncHandler.js";

/**
 * GET /api/me
 * Returns the authenticated user as loaded from MongoDB by `verifyToken`.
 * The role/subscription values here are read fresh from the database on every
 * request, never from the token payload.
 */
export const getMe = asyncHandler(async (req, res) => {
  res.json({ success: true, user: req.user });
});
