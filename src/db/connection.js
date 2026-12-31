import dns from "node:dns";
import { MongoClient } from "mongodb";
import { config } from "../config/env.js";

/**
 * Connection lifecycle rules (see PROJECT_CONTEXT.md):
 *  - ONE MongoClient for the whole process.
 *  - The connect promise is cached, so concurrent requests never open a second
 *    connection and the driver's pool is reused.
 *  - A FAILED promise is cleared rather than cached, so a transient outage does
 *    not poison every later request with a stale rejection.
 *  - The client is never closed per request; only on shutdown.
 */

const DNS_FALLBACK_SERVERS = ["8.8.8.8", "1.1.1.1"];

const clientOptions = {
  serverSelectionTimeoutMS: 15_000,
  connectTimeoutMS: 15_000,
  maxPoolSize: 10,
  minPoolSize: 0,
  retryWrites: true,
};

/** @type {Promise<MongoClient> | null} */
let clientPromise = null;
/** @type {MongoClient | null} */
let client = null;

function isDnsResolutionError(error) {
  const haystack = `${error?.message ?? ""} ${error?.cause?.message ?? ""}`;
  return /querySrv|queryTxt|queryA\b|ENOTFOUND|EAI_AGAIN|getaddrinfo|ECONNREFUSED/i.test(haystack);
}

async function openClient() {
  const mongo = new MongoClient(config.mongodbUri, clientOptions);
  try {
    await mongo.connect();
    return mongo;
  } catch (error) {
    // A client that failed to connect must be closed or it leaks sockets.
    await mongo.close().catch(() => {});
    throw error;
  }
}

async function establishConnection() {
  try {
    return await openClient();
  } catch (error) {
    // Development-only shim: this machine's default resolver (127.0.0.1)
    // refuses DNS queries, which breaks every mongodb+srv:// connection.
    // Retrying with public resolvers is harmless locally and never runs in
    // production, where the platform resolver already works.
    if (config.isProduction || !isDnsResolutionError(error)) throw error;

    console.warn("[mongo] DNS resolution failed — retrying with public resolvers (development only).");
    dns.setServers(DNS_FALLBACK_SERVERS);
    return await openClient();
  }
}

/**
 * Returns the shared, connected MongoClient. The promise is memoised so the
 * connection is established exactly once; a rejection clears the memo so the
 * next call retries instead of reusing a failed promise.
 */
export function connectToMongoDB() {
  if (!clientPromise) {
    clientPromise = establishConnection()
      .then((mongo) => {
        client = mongo;
        console.log(`[mongo] Connected to database "${config.mongodbDatabase}"`);
        return mongo;
      })
      .catch((error) => {
        clientPromise = null;
        client = null;
        console.error(`[mongo] Connection failed: ${error.message}`);
        throw error;
      });
  }
  return clientPromise;
}

/** Returns the configured database, connecting first if necessary. */
export async function getDb() {
  const mongo = await connectToMongoDB();
  return mongo.db(config.mongodbDatabase);
}

/** Closes the shared client. Called on shutdown only. */
export async function closeMongoDB() {
  const pending = clientPromise;
  clientPromise = null;
  const mongo = client;
  client = null;
  // Swallow a still-pending or already-rejected promise.
  await pending?.catch(() => {});
  if (mongo) await mongo.close().catch(() => {});
}
