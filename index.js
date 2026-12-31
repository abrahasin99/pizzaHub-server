import { config } from "./src/config/env.js";
import { createApp } from "./src/app.js";
import { connectToMongoDB, closeMongoDB } from "./src/db/connection.js";
import { ensureIndexes } from "./src/db/indexes.js";

async function bootstrap() {
  // Fail fast: do not accept traffic if the database is unreachable.
  await connectToMongoDB();
  await ensureIndexes();

  const app = createApp();

  const server = app.listen(config.port, () => {
    console.log(`[server] PizzaHub API listening on http://localhost:${config.port}`);
    console.log(`[server] CORS origin: ${config.frontendUrl}`);
    console.log(`[server] Environment: ${config.isProduction ? "production" : "development"}`);
  });

  let shuttingDown = false;
  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\n[server] ${signal} received, shutting down gracefully...`);

    server.close(async () => {
      console.log("[server] HTTP server closed.");
      await closeMongoDB();
      console.log("[server] Database connection closed.");
      process.exit(0);
    });

    // Force exit if connections refuse to drain.
    setTimeout(() => process.exit(1), 10_000).unref();
  }

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

bootstrap().catch((error) => {
  console.error("[server] Failed to start:", error);
  process.exit(1);
});
