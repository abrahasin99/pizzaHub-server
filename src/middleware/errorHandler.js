import { config } from "../config/env.js";
import { AppError } from "./AppError.js";

/** Terminal 404 for any unmatched route. */
export function notFoundHandler(req, _res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
}

/**
 * Central error handler. Must be registered last and keep its 4-arg signature
 * so Express recognises it as an error middleware.
 *
 * - Operational AppError  -> its own status and message are returned.
 * - Malformed JSON body   -> 400 with a friendly message.
 * - Anything else         -> logged in full, returned as a generic 500 so no
 *                            stack trace or internal detail ever leaks.
 */
export function errorHandler(error, req, res, _next) {
  let status = error?.statusCode ?? error?.status ?? 500;
  let message = error?.message;
  let details = error?.details;

  // Body-parser / JSON syntax errors surface as SyntaxError with a status.
  if (error?.type === "entity.parse.failed" || error instanceof SyntaxError) {
    status = 400;
    message = "Request body is not valid JSON";
    details = undefined;
  }

  const isServerError = status >= 500;

  if (isServerError) {
    // Full detail stays in the server logs only.
    console.error(`[error] ${req.method} ${req.originalUrl} ->`, error);
  }

  if (isServerError && config.isProduction) {
    message = "Internal server error";
    details = undefined;
  }

  const body = { success: false, message: message || "Something went wrong" };
  if (details !== undefined) body.details = details;

  res.status(status).json(body);
}
