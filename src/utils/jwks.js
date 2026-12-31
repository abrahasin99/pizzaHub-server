import { createRemoteJWKSet } from "jose";
import { config } from "../config/env.js";

/**
 * Remote JWKS cache.
 *
 * Better Auth's jwt() plugin publishes its public keys at AUTH_JWKS_URL.
 * `createRemoteJWKSet` downloads them once, caches them, honours `cacheMaxAge`,
 * and automatically re-fetches when a token arrives with an unknown `kid`
 * (e.g. after a key rotation) — with `cooldownDuration` guarding against a
 * flood of re-fetches.
 *
 * Created lazily so a JWKS fetch failure at boot doesn't prevent the server
 * from starting; it will be retried on the first authenticated request.
 */
let remoteJwks = null;

export function getJwks() {
  if (!remoteJwks) {
    remoteJwks = createRemoteJWKSet(new URL(config.authJwksUrl), {
      cooldownDuration: 30_000,
      cacheMaxAge: 10 * 60_000,
      timeoutDuration: 10_000,
    });
  }
  return remoteJwks;
}

/** Test seam: lets a suite inject a local JWKS instead of a remote one. */
export function setJwks(jwks) {
  remoteJwks = jwks;
}
