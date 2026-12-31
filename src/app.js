import express from "express";
import cors from "cors";
import { config } from "./config/env.js";
import { apiRouter } from "./routes/index.js";
import { notFoundHandler, errorHandler } from "./middleware/errorHandler.js";

export function createApp() {
  const app = express();

  app.disable("x-powered-by");

  // Stripe verifies webhooks against the exact raw bytes that were sent, so the
  // raw body parser must run before express.json() and is scoped to the webhook
  // path only. Everything else keeps the normal JSON parser.
  app.use("/api/webhooks/stripe", express.raw({ type: "application/json" }));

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
