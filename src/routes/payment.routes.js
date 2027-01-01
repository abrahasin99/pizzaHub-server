import { Router } from "express";
import {
  createCheckoutSession,
  getPaymentStatus,
  stripeWebhook,
} from "../controllers/payment.controller.js";
import { verifyToken } from "../middleware/verifyToken.js";
import { requireRole } from "../middleware/requireRole.js";

const router = Router();

// --- Vendor payment routes ---

/** POST /api/payments/checkout - Vendor: create Stripe Checkout Session */
router.post("/checkout", verifyToken, requireRole("vendor"), createCheckoutSession);

/** GET /api/payments/status/:sessionId - Vendor: check payment status */
router.get("/status/:sessionId", verifyToken, getPaymentStatus);

// --- Stripe webhook (no auth - Better Auth handles its own route) ---
// This endpoint must NOT use express.json() since Stripe verifies the raw bytes.
// It is mounted at the app level with express.raw().
router.post("/", stripeWebhook);

export const paymentRouter = router;