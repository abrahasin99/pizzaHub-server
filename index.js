import { config } from "./src/config/env.js";
import { createApp } from "./src/app.js";

const app = createApp();

const server = app.listen(config.port, () => {
  console.log(`[server] PizzaHub API listening on http://localhost:${config.port}`);
  console.log(`[server] CORS origin: ${config.frontendUrl}`);
  console.log(`[server] Environment: ${config.isProduction ? "production" : "development"}`);
});

function shutdown(signal) {
  console.log(`\n[server] ${signal} received, shutting down gracefully...`);
  server.close(() => {
    console.log("[server] HTTP server closed.");
    process.exit(0);
  });
  // Force exit if connections refuse to drain.
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
