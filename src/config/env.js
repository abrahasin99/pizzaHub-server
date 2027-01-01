import "dotenv/config";

/**
 * Fail-fast environment loader.
 *
 * Every variable the server needs is validated once at boot so a typo or a
 * missing value surfaces immediately instead of as a confusing runtime error
 * halfway through a request.
 */

const REQUIRED = [
  "MONGODB_URI",
  "MONGODB_DATABASE",
  "AUTH_ISSUER",
  "AUTH_AUDIENCE",
  "AUTH_JWKS_URL",
  "STRIPE_SECRET_KEY",
  "IMGBB_API_KEY",
  "FRONTEND_URL",
];

const missing = REQUIRED.filter((name) => !process.env[name]?.trim());

if (missing.length > 0) {
  console.error(`[env] Missing required environment variables:\n  - ${missing.join("\n  - ")}`);
  console.error("[env] Copy .env.example to .env and fill in the values.");
  process.exit(1);
}

/** Trimmed accessor for an optional variable. */
function optional(name) {
  return process.env[name]?.trim() || undefined;
}

/** Parse a URL or exit with a clear message naming the variable. */
function requireUrl(name) {
  const raw = process.env[name].trim();
  try {
    return new URL(raw).origin;
  } catch {
    console.error(`[env] ${name} must be a valid URL, got: "${raw}"`);
    process.exit(1);
  }
}

const isProduction = process.env.NODE_ENV === "production";

const webhookSecret = optional("STRIPE_WEBHOOK_SECRET");
if (!webhookSecret && isProduction) {
  console.error(
    "[env] STRIPE_WEBHOOK_SECRET is required in production — without it every Stripe webhook is rejected.",
  );
  process.exit(1);
}
if (!webhookSecret) {
  console.warn(
    "[env] STRIPE_WEBHOOK_SECRET is not set — /api/webhooks/stripe will return 503. " +
      "Run `stripe listen --forward-to localhost:8000/api/webhooks/stripe` and paste the whsec_... value.",
  );
}

const port = Number(process.env.PORT ?? 8000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`[env] PORT must be an integer between 1 and 65535, got: "${process.env.PORT}"`);
  process.exit(1);
}

export const config = Object.freeze({
  isProduction,
  isDevelopment: !isProduction,
  port,

  mongodbUri: process.env.MONGODB_URI.trim(),
  mongodbDatabase: process.env.MONGODB_DATABASE.trim(),

  /** Issuer/audience must match the client's Better Auth jwt() options exactly. */
  authIssuer: requireUrl("AUTH_ISSUER"),
  // Audience is an opaque identifier ("pizzahub-api"), not necessarily a URL —
  // do not run it through requireUrl(), which would reject non-URL values.
  authAudience: process.env.AUTH_AUDIENCE.trim(),
  authJwksUrl: process.env.AUTH_JWKS_URL.trim(),

  stripeSecretKey: process.env.STRIPE_SECRET_KEY.trim(),
  stripeWebhookSecret: webhookSecret,

  imgbbApiKey: process.env.IMGBB_API_KEY.trim(),

  /** Exact origin allowed by CORS. */
  frontendUrl: requireUrl("FRONTEND_URL"),
});
