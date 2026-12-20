import { env } from '../config/env.js';

// CSRF guard for cookie-authenticated endpoints (refresh/logout).
// Bearer-token endpoints are immune to CSRF; these two are not.
// Requests without an Origin header (curl, tests) are allowed — browsers
// always attach Origin to cross-site POSTs, which is the threat here.
function allowedOrigins() {
  try {
    return [new URL(env.clientUrl).origin];
  } catch {
    return [];
  }
}

const allowed = allowedOrigins();

export default function originCheck(req, res, next) {
  const origin = req.headers.origin;
  if (origin && !allowed.includes(origin)) {
    return res.status(403).json({ success: false, message: 'Request origin not allowed' });
  }
  return next();
}
