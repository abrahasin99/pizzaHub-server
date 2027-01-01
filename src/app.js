import express from "express";
import cors from "cors";
import { config } from "./config/env.js";
import { apiRouter } from "./routes/index.js";
import { notFoundHandler, errorHandler } from "./middleware/errorHandler.js";
import Stripe from "stripe";
import { AppError } from "./middleware/AppError.js";
import { getCollection } from "./db/collections.js";
import { ObjectId } from "mongodb";

/** Webhook metadata carries ids as strings; user _ids are stored as ObjectIds. */
function toObjectId(value) {
  return typeof value === "string" && /^[a-f\d]{24}$/i.test(value)
    ? new ObjectId(value)
    : value;
}

// No apiVersion pin: the installed stripe-node SDK rejects old pinned
// versions (it validates against its own supported list at request time).
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

export function createApp() {
  const app = express();

  app.disable("x-powered-by");

  // Stripe verifies webhooks against the exact raw bytes that were sent, so the
  // raw body parser must run before express.json() and is scoped to the webhook
  // path only. Everything else keeps the normal JSON parser.
  app.use(
    "/api/webhooks/stripe",
    express.raw({ type: "application/json" }),
    async (req, res, next) => {
      const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

      if (!webhookSecret) {
        throw new AppError(
          "Stripe webhook secret is not configured (STRIPE_WEBHOOK_SECRET) — run `stripe listen --forward-to localhost:8000/api/webhooks/stripe` and set the whsec_ value",
          503
        );
      }

      let event;

      try {
        // express.raw() puts the exact request bytes in req.body — that raw
        // payload is what Stripe signs. (Previously this read the never-set
        // req.stripeBody, so verification always threw and no payment ever
        // activated Premium.)
        // NOTE: stripe-node v23's constructEvent is (payload, header, secret)
        // — the header comes BEFORE the secret, unlike older SDK versions.
        event = stripe.webhooks.constructEvent(
          req.body,
          req.headers["stripe-signature"],
          webhookSecret
        );
      } catch (err) {
        console.error(`[stripe] Webhook signature verification failed: ${err.message}`);
        throw new AppError(
          "Webhook signature verification failed",
          400
        );
      }

      // Handle the checkout.session.completed event
      if (event.type === "checkout.session.completed") {
        const session = event.data.object;

        const vendorId = session.metadata?.vendorId;

        if (!vendorId) {
          console.error("[stripe] Missing vendorId in webhook metadata");
          throw new AppError("Invalid webhook payload", 400);
        }

        const vendorsCollection = await getCollection("users");
        const transactionsCollection = await getCollection("transactions");

        // Update vendor subscription
        await vendorsCollection.updateOne(
          { _id: toObjectId(vendorId) },
          {
            $set: {
              subscriptionPlan: "premium",
              subscriptionExpiresAt: new Date(Date.now() + 30 * 365 * 24 * 60 * 60 * 1000),
            },
          }
        );

        // Save transaction record
        await transactionsCollection.insertOne({
          vendorId,
          plan: "premium",
          amount: session.amount_total / 100,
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
    }
  );

  app.use(
    cors({
      origin: config.frontendUrl,
      credentials: true,
      methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
      maxAge: 86400,
    }),
  );

  app.use(express.json({ limit: "1mb" }));

  app.use("/api", apiRouter);

  // Registered last: 404 for anything unmatched, then the central error handler.
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}