/**
 * Wraps an async route handler so a rejected promise is forwarded to Express
 * 5's error middleware instead of becoming an unhandled rejection.
 *
 * Express 5 already forwards rejected promises, but wrapping keeps every
 * controller uniformly safe and makes the intent explicit at the call site.
 */
export const asyncHandler = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);
