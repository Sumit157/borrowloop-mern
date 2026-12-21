import { env } from '../config/env.js';

// Central handler for every error thrown in routes/controllers.
// In production a 500 never leaks the internal message or stack.
export default function errorHandler(err, req, res, _next) {
  const status = err.status || err.statusCode || 500;

  if (status >= 500) {
    console.error(`[error] ${req.method} ${req.originalUrl}`, err);
  }

  const message =
    status >= 500 && env.isProduction ? 'Internal server error' : err.message || 'Internal server error';

  res.status(status).json({ success: false, message });
}
