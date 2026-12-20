import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { env } from '../config/env.js';

// Overridable so token expiry can be verified end-to-end (e.g. JWT_ACCESS_TTL=3s);
// default stays 15m.
export const ACCESS_TOKEN_TTL = process.env.JWT_ACCESS_TTL || '15m';
export const REFRESH_TOKEN_TTL = '30d';
export const REFRESH_TOKEN_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
export const REFRESH_COOKIE_NAME = 'bl_refresh';
// Cookie is only sent to auth endpoints, never to the rest of the API.
export const REFRESH_COOKIE_PATH = '/api/v1/auth';

export function signAccessToken(user) {
  return jwt.sign({ sub: String(user._id), role: user.role, type: 'access' }, env.jwtAccessSecret, {
    expiresIn: ACCESS_TOKEN_TTL,
  });
}

export function signRefreshToken(userId, jti) {
  return jwt.sign({ sub: String(userId), jti, type: 'refresh' }, env.jwtRefreshSecret, {
    expiresIn: REFRESH_TOKEN_TTL,
  });
}

export function verifyAccessToken(token) {
  return jwt.verify(token, env.jwtAccessSecret);
}

export function verifyRefreshToken(token) {
  return jwt.verify(token, env.jwtRefreshSecret);
}

// Raw refresh tokens are never stored; only this digest goes to the database.
export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function newJti() {
  return crypto.randomUUID();
}

const cookieBase = {
  httpOnly: true,
  secure: env.isProduction,
  // Production deploys are cross-site (Vercel <-> Render), which requires
  // SameSite=None; Secure. Local dev is same-site, so Lax is enough.
  sameSite: env.isProduction ? 'none' : 'lax',
  path: REFRESH_COOKIE_PATH,
};

export function setRefreshCookie(res, token) {
  res.cookie(REFRESH_COOKIE_NAME, token, { ...cookieBase, maxAge: REFRESH_TOKEN_MAX_AGE_MS });
}

export function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE_NAME, cookieBase);
}
