
import express from "express";
import cors from "cors";
import { config } from "./config/env.js";
import { apiRouter } from "./routes/index.js";
import {
  notFoundHandler,
  errorHandler,
} from "./middleware/errorHandler.js";
import Stripe from "stripe";
import { AppError } from "./middleware/AppError.js";
import { getCollection } from "./db/collections.js";
import { ObjectId } from "mongodb";

/**
 * Webhook metadata carries IDs as strings;
 * user _ids are stored as MongoDB ObjectIds.
 */
function toObjectId(value) {
  return typeof value === "string" && /^[a-f\d]{24}$/i.test(value)
    ? new ObjectId(value)
    : value;
}

// Initialize Stripe
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

/**
 * Create Express application.
 */
export function createApp() {
  const app = express();

  app.disable("x-powered-by");

  /**
   * Stripe webhook
   * Must be registered before express.json()
   * because Stripe requires the original raw request body.
   */
  app.use(
    "/api/webhooks/stripe",
    express.raw({ type: "application/json" }),
    async (req, res, next) => {
      try {
        const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

        if (!webhookSecret) {
          throw new AppError(
            "Stripe webhook secret is not configured.",
            503
          );
        }

        let event;

        try {
          event = stripe.webhooks.constructEvent(
            req.body,
            req.headers["stripe-signature"],
            webhookSecret
          );
        } catch (err) {
          console.error(
            `[stripe] Webhook signature verification failed: ${err.message}`
          );

          throw new AppError(
            "Webhook signature verification failed",
            400
          );
        }

        // Successful checkout
        if (event.type === "checkout.session.completed") {
          const session = event.data.object;
          const vendorId = session.metadata?.vendorId;

          if (!vendorId) {
            console.error("[stripe] Missing vendorId in webhook metadata");
            throw new AppError("Invalid webhook payload", 400);
          }

          const vendorsCollection = await getCollection("users");
          const transactionsCollection = await getCollection("transactions");

          // Upgrade vendor subscription
          await vendorsCollection.updateOne(
            { _id: toObjectId(vendorId) },
            {
              $set: {
                subscriptionPlan: "premium",
                subscriptionExpiresAt: new Date(
                  Date.now() + 30 * 365 * 24 * 60 * 60 * 1000
                ),
              },
            }
          );

          // Save successful transaction
          await transactionsCollection.insertOne({
            vendorId,
            plan: "premium",
            amount: session.amount_total / 100,
            currency: session.currency || "usd",
            stripeSessionId: session.id,
            status: "succeeded",
            createdAt: new Date(),
          });

          console.log(
            `[stripe] Vendor ${vendorId} upgraded to Premium via webhook`
          );
        }

        // Failed or expired payment
        if (
          event.type === "checkout.session.expired" ||
          event.type === "payment_intent.payment_failed"
        ) {
          const session = event.data.object;

          const transactionsCollection = await getCollection("transactions");

          await transactionsCollection.insertOne({
            vendorId: session.metadata?.vendorId,
            plan: "free",
            amount: 0,
            currency: session.currency || "usd",
            stripeSessionId: session.id,
            status: "failed",
            createdAt: new Date(),
          });

          console.log(
            `[stripe] Payment failed for vendor ${session.metadata?.vendorId}`
          );
        }

        return res.json({ received: true });
      } catch (error) {
        next(error);
      }
    }
  );

  /**
   * CORS configuration
   */
  app.use(
    cors({
      origin: config.frontendUrl,
      credentials: true,
      methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
      maxAge: 86400,
    })
  );

  /**
   * Parse JSON request bodies
   */
  app.use(express.json({ limit: "1mb" }));

  /**
   * API routes
   */
  app.use("/api", apiRouter);

  /**
   * Error handling middleware
   */
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

/**
 * Export Express application for Vercel.
 */
const app = createApp();

export default app;