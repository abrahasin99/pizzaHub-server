import { asyncHandler } from "../middleware/asyncHandler.js";
import Stripe from "stripe";
import { getCollection } from "../db/collections.js";
import { AppError } from "../middleware/AppError.js";
import { verifyToken } from "../middleware/verifyToken.js";

// No apiVersion pin (see app.js) — the installed SDK rejects old pins.
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
  maxNetworkRetries: 2,
});

/**
 * POST /api/payments/checkout - Vendor: create Stripe Checkout Session for Premium upgrade
 */
export const createCheckoutSession = asyncHandler(async (req, res, next) => {
  const user = req.user;

  if (!user || user.role !== "vendor") {
    throw new AppError("Only vendors can upgrade to Premium", 403);
  }

  const vendorsCollection = await getCollection("users");
  const vendorDoc = await vendorsCollection.findOne({ _id: user.id });

  if (!vendorDoc) {
    throw new AppError("Vendor not found", 404);
  }

  // If already Premium, reject
  if (vendorDoc.subscriptionPlan === "premium") {
    throw new AppError("This vendor is already on the Premium plan", 400);
  }

  // Create Stripe Checkout Session
  const session = await stripe.checkout.sessions.create({
    // Newer Stripe APIs dropped payment_method_types in favour of this.
    allowed_payment_method_types: ["card"],
    line_items: [
      {
        price_data: {
          currency: "usd",
          product_data: {
            name: "PizzaHub Premium Subscription",
            description: "Unlimited menu items and premium dashboard benefits",
          },
          unit_amount: 1900, // $19.00
        },
        quantity: 1,
      },
    ],
    mode: "payment",
    // Stripe metadata/reference values must be strings; user.id is an ObjectId.
    client_reference_id: String(user.id),
    success_url: `${process.env.FRONTEND_URL}/payment-success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${process.env.FRONTEND_URL}/payment-cancelled`,
    metadata: {
      vendorId: String(user.id),
      plan: "premium",
    },
  });

  res.json({
    success: true,
    url: session.url,
    sessionId: session.id,
  });
});

/**
 * GET /api/payments/status/:sessionId - Vendor: check payment status
 */
export const getPaymentStatus = asyncHandler(async (req, res, next) => {
  const { sessionId } = req.params;

  if (!sessionId) {
    throw new AppError("Invalid session ID", 400);
  }

  const session = await stripe.checkout.sessions.retrieve(sessionId);

  res.json({
    success: true,
    status: session.status,
    amount_total: session.amount_total,
    currency: session.currency,
  });
});

/**
 * POST /api/payments/webhook - Stripe webhook endpoint
 */
export const stripeWebhook = asyncHandler(async (req, res, next) => {
  const sig = req.headers["stripe-signature"];
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!webhookSecret) {
    // In dev without webhook secret, still process but log warning
    console.warn("[stripe] No webhook secret configured");
  }

  let event;

  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      webhookSecret,
      req.headers["stripe-signature"]
    );
  } catch (err) {
    console.error(`[stripe] Webhook signature verification failed: ${err.message}`);
    throw new AppError("Webhook signature verification failed", 400);
  }

  // Handle the checkout.session.completed event
  if (event.type === "checkout.session.completed") {
    const session = event.data.object;

    const vendorId = session.metadata?.vendorId;
    const plan = session.metadata?.plan;

    if (!vendorId) {
      console.error("[stripe] Missing vendorId in webhook metadata");
      throw new AppError("Invalid webhook payload", 400);
    }

    const vendorsCollection = await getCollection("users");
    const transactionsCollection = await getCollection("transactions");

    // Update vendor subscription
    await vendorsCollection.updateOne(
      { _id: vendorId },
      {
        $set: {
          subscriptionPlan: "premium",
          subscriptionExpiresAt: new Date(Date.now() + 30 * 365 * 24 * 60 * 60 * 1000), // 3 years
        },
      }
    );

    // Save transaction record
    await transactionsCollection.insertOne({
      vendorId,
      plan: "premium",
      amount: session.amount_total / 100, // Convert from cents
      currency: session.currency || "usd",
      stripeSessionId: session.id,
      status: "succeeded",
      createdAt: new Date(),
    });

    console.log(`[stripe] Vendor ${vendorId} upgraded to Premium via webhook`);
  }

  // Handle payment failed
  if (event.type === "checkout.session.expired" || event.type === "payment_intent.payment_failed") {
    const session = event.data.object;

    const vendorsCollection = await getCollection("users");
    const transactionsCollection = await getCollection("transactions");

    // Optionally mark the vendor's subscription as still free
    await vendorsCollection.updateOne(
      { _id: session.metadata?.vendorId },
      {
        $set: {
          subscriptionPlan: "free",
          subscriptionExpiresAt: null,
        },
      }
    );

    // Save failed transaction
    await transactionsCollection.insertOne({
      vendorId: session.metadata?.vendorId,
      plan: "free",
      amount: 0,
      currency: "usd",
      stripeSessionId: session.id,
      status: "failed",
      createdAt: new Date(),
    });

    console.log(`[stripe] Payment failed for vendor ${session.metadata?.vendorId}`);
  }

  res.json({ received: true });
});