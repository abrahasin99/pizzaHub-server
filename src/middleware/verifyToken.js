import { jwtVerify } from "jose";
import { ObjectId } from "mongodb";
import { config } from "../config/env.js";
import { getCollection } from "../db/collections.js";
import { getJwks } from "../utils/jwks.js";
import { asyncHandler } from "./asyncHandler.js";
import { unauthorized, forbidden } from "./AppError.js";

/** Better Auth's jwt() plugin defaults to EdDSA (Ed25519) signing keys. */
const ALLOWED_ALGORITHMS = ["EdDSA"];

function readBearerToken(req) {
  const header = req.headers.authorization;
  if (!header) throw unauthorized("Missing Authorization header. Expected 'Bearer <token>'.");

  const [scheme, token, ...rest] = header.split(" ");
  if (scheme !== "Bearer" || !token || rest.length > 0) {
    throw unauthorized("Authorization header must use the 'Bearer <token>' format.");
  }
  return token;
}

/**
 * Authenticates a request and attaches the CURRENT user to `req.user`.
 *
 * Two independent steps, on purpose:
 *
 *  1. Verify the JWT signature against Better Auth's JWKS, plus expiration,
 *     issuer and audience. This proves the token really came from our auth
 *     server and has not been tampered with.
 *
 *  2. Reload the user from MongoDB using the token's `sub`. Signature
 *     verification alone would let a revoked role or a blocked account keep
 *     working until the token expired (default 15m–1h). Reading the record
 *     makes role, isBlocked and subscriptionPlan authoritative on EVERY
 *     request — so no client-supplied or stale claim can ever grant access.
 *
 * Failure modes -> 401 (not authenticated) vs 403 (authenticated but not
 * allowed). A blocked account gets 403, an unknown/expired/invalid token 401.
 */
export const verifyToken = asyncHandler(async (req, _res, next) => {
  const token = readBearerToken(req);

  let payload;
  try {
    ({ payload } = await jwtVerify(token, getJwks(), {
      issuer: config.authIssuer,
      audience: config.authAudience,
      algorithms: ALLOWED_ALGORITHMS,
    }));
  } catch (error) {
    if (error?.code === "ERR_JWT_EXPIRED") {
      throw unauthorized("Your session has expired. Please sign in again.");
    }
    if (error?.code === "ERR_JWKS_NO_MATCHING_KEY") {
      // Unknown kid -> the signing key rotated; the remote JWKS re-fetches
      // itself, so this means the token is genuinely not ours.
      throw unauthorized("Invalid token signing key.");
    }
    throw unauthorized("Invalid or unverifiable token.");
  }

  const userId = payload.sub;
  if (!userId) throw unauthorized("Token is missing its subject claim.");

  const users = await getCollection("users");
  // Better Auth's Mongo adapter stores _id as an ObjectId, while the JWT sub
  // is a string — querying with the raw string never matches.
  const user = await users.findOne({
    _id: ObjectId.isValid(userId) ? new ObjectId(userId) : userId,
  });

  if (!user) throw unauthorized("This account no longer exists.");
  if (user.isBlocked) throw forbidden("This account has been blocked. Contact support.");

  req.user = {
    id: user._id,
    name: user.name,
    email: user.email,
    image: user.image ?? null,
    // Fail closed: an account with no role is treated as a customer.
    role: user.role === "admin" || user.role === "vendor" ? user.role : "customer",
    businessName: user.businessName ?? null,
    subscriptionPlan: user.subscriptionPlan === "premium" ? "premium" : "free",
    subscriptionExpiresAt: user.subscriptionExpiresAt ?? null,
    // Blocked accounts were already rejected above, so this is false here —
    // but report the stored value rather than a hardcoded constant.
    isBlocked: Boolean(user.isBlocked),
  };

  next();
});
