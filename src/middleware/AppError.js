/**
 * Operational error carrying an HTTP status code.
 *
 * Anything thrown as an AppError is considered intentional: its message is
 * safe to return to the client. Everything else is treated as a bug and is
 * logged in full but replaced with a generic message in the response.
 */
export class AppError extends Error {
  constructor(message, statusCode = 500, details) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace?.(this, AppError);
  }
}

export const badRequest = (message, details) => new AppError(message, 400, details);
export const unauthorized = (message = "Authentication required") => new AppError(message, 401);
export const forbidden = (message = "You do not have permission to perform this action") =>
  new AppError(message, 403);
export const notFoundError = (message = "Resource not found") => new AppError(message, 404);
export const conflict = (message, details) => new AppError(message, 409, details);
export const tooManyRequests = (message = "Too many requests, please try again later") =>
  new AppError(message, 429);
export const badGateway = (message = "Upstream service unavailable") => new AppError(message, 502);
