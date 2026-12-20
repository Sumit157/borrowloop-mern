import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { initTestApp } from './testApp.js';
import User from '../models/User.js';
import Session from '../models/Session.js';

// Set by vitest.config.js test.env. Read directly from process.env because
// statically importing config/env.js would evaluate it before the test DB
// sets MONGODB_URI (config/env caches values at import time).
const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET;

let app;
let cleanup;

const PASSWORD = 'supersecret1';

function uniqueEmail(prefix = 'user') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
}

async function registerUser(prefix = 'user', extra = {}) {
  const email = uniqueEmail(prefix);
  const res = await request(app).post('/api/v1/auth/register').send({
    name: 'Test User',
    email,
    password: PASSWORD,
    ...extra,
  });
  return { res, email };
}

function cookieValue(setCookieHeader, name) {
  const list = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader || ''];
  const row = list.find((value) => value.startsWith(`${name}=`));
  return row ? row.split(';')[0].slice(name.length + 1) : null;
}

beforeAll(async () => {
  ({ app, cleanup } = await initTestApp());
});

afterAll(async () => {
  await cleanup();
});

describe('POST /api/v1/auth/register', () => {
  it('creates an account, returns no passwordHash and sets an HttpOnly refresh cookie', async () => {
    const { res, email } = await registerUser();

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
    expect(res.body.data.user.email).toBe(email);
    expect(res.body.data.user.role).toBe('user');
    expect(res.body.data.accessToken).toEqual(expect.any(String));
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');

    const setCookie = res.headers['set-cookie'].join(';');
    expect(setCookie).toContain('bl_refresh=');
    expect(setCookie.toLowerCase()).toContain('httponly');
    expect(setCookie).toContain('Path=/api/v1/auth');

    const dbUser = await User.findOne({ email }).select('+passwordHash');
    expect(dbUser.passwordHash).toMatch(/^\$2/);
  });

  it('normalises email case', async () => {
    const email = uniqueEmail('MixedCase');
    const res = await request(app).post('/api/v1/auth/register').send({
      name: 'Case User',
      email: email.toUpperCase().replace('@EXAMPLE.COM', '@example.com'),
      password: PASSWORD,
    });

    expect(res.status).toBe(201);
    const dbUser = await User.findOne({ email: email.toLowerCase() });
    expect(dbUser).not.toBeNull();
  });

  it('rejects a duplicate email with 409', async () => {
    const { email } = await registerUser('dupe');
    const res = await request(app).post('/api/v1/auth/register').send({
      name: 'Again',
      email: email.toUpperCase(),
      password: PASSWORD,
    });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(await User.countDocuments({ email })).toBe(1);
  });

  it('rejects invalid payloads with 400 and an errors array', async () => {
    const cases = [
      { name: '', email: 'a@b.com', password: PASSWORD },
      { name: 'X', email: 'not-an-email', password: PASSWORD },
      { name: 'X', email: uniqueEmail(), password: 'short' },
      { name: 'X', email: uniqueEmail() },
    ];

    for (const body of cases) {
      const res = await request(app).post('/api/v1/auth/register').send(body);
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Validation failed');
      expect(Array.isArray(res.body.errors)).toBe(true);
      expect(res.body.errors[0]).toHaveProperty('path');
      expect(res.body.errors[0]).toHaveProperty('message');
    }
  });

  it('ignores client attempts to set role, verification, status or passwordHash', async () => {
    const { res, email } = await registerUser('escalation', {
      role: 'admin',
      isVerified: true,
      isActive: false,
      passwordHash: 'forged',
    });

    expect(res.status).toBe(201);
    const dbUser = await User.findOne({ email }).select('+passwordHash');
    expect(dbUser.role).toBe('user');
    expect(dbUser.isVerified).toBe(false);
    expect(dbUser.isActive).toBe(true);
    expect(dbUser.passwordHash).not.toBe('forged');
  });
});

describe('POST /api/v1/auth/login', () => {
  it('returns tokens for valid credentials', async () => {
    const { email } = await registerUser('login-ok');
    const res = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toEqual(expect.any(String));
    expect(res.body.data.user.email).toBe(email);
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');
  });

  it('returns an identical generic 401 for wrong password and unknown email', async () => {
    const { email } = await registerUser('login-generic');

    const wrongPassword = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'definitely-wrong-1' });
    const unknownEmail = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: uniqueEmail('ghost'), password: 'definitely-wrong-1' });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
  });

  it('rejects inactive accounts with the same generic 401', async () => {
    const { email } = await registerUser('login-inactive');
    await User.updateOne({ email }, { isActive: false });

    const res = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD });

    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Invalid email or password');
  });

  it('rejects invalid payloads with 400', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({ email: 'nope' });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Validation failed');
  });
});

describe('GET /api/v1/auth/me', () => {
  let accessToken;
  let userId;
  let email;

  beforeAll(async () => {
    ({ email } = await registerUser('me'));
    const res = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD });
    accessToken = res.body.data.accessToken;
    userId = res.body.data.user._id;
  });

  it('rejects requests without a token', async () => {
    const res = await request(app).get('/api/v1/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('rejects malformed tokens', async () => {
    const res = await request(app).get('/api/v1/auth/me').set('Authorization', 'Bearer garbage');
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Invalid access token');
  });

  it('rejects an expired access token with a specific message', async () => {
    const expired = jwt.sign({ sub: userId, role: 'user', type: 'access' }, ACCESS_SECRET, {
      expiresIn: '-1s',
    });
    const res = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${expired}`);
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Access token expired');
  });

  it('rejects a refresh-typed token presented as an access token', async () => {
    const wrongType = jwt.sign({ sub: userId, jti: 'x', type: 'refresh' }, ACCESS_SECRET, {
      expiresIn: '15m',
    });
    const res = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${wrongType}`);
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Invalid access token');
  });

  it('rejects a token signed with the wrong secret', async () => {
    const forged = jwt.sign({ sub: userId, role: 'user', type: 'access' }, 'not-the-secret', {
      expiresIn: '15m',
    });
    const res = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${forged}`);
    expect(res.status).toBe(401);
  });

  it('returns the current user without the passwordHash', async () => {
    const res = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${accessToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe(email);
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');
  });

  it('locks out deactivated accounts even with a still-valid token', async () => {
    await User.updateOne({ _id: userId }, { isActive: false });
    const res = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${accessToken}`);
    expect(res.status).toBe(401);
    expect(res.body.message).toBe('Account is inactive');
    await User.updateOne({ _id: userId }, { isActive: true });
  });
});

describe('POST /api/v1/auth/refresh', () => {
  let email;
  let originalCookie; // consumed by the rotation test below
  let rotatedCookie; // issued by the rotation test, still unused at that point

  beforeAll(async () => {
    ({ email } = await registerUser('refresh'));
    const res = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD });
    originalCookie = cookieValue(res.headers['set-cookie'], 'bl_refresh');
    expect(originalCookie).toBeTruthy();
  });

  it('rotates the refresh token and returns a new access token', async () => {
    const res = await request(app).post('/api/v1/auth/refresh').set('Cookie', `bl_refresh=${originalCookie}`);

    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toEqual(expect.any(String));
    expect(res.body.data.user.email).toBe(email);

    rotatedCookie = cookieValue(res.headers['set-cookie'], 'bl_refresh');
    expect(rotatedCookie).toBeTruthy();
    expect(rotatedCookie).not.toBe(originalCookie);
  });

  it('treats reuse of a rotated token as theft and revokes all active sessions', async () => {
    // `originalCookie` was consumed above -> replaying it must kill everything,
    // including the still-unused session created by the rotation.
    const res = await request(app).post('/api/v1/auth/refresh').set('Cookie', `bl_refresh=${originalCookie}`);
    expect(res.status).toBe(401);

    const user = await User.findOne({ email });
    const activeSessions = await Session.countDocuments({ user: user._id, revokedAt: null });
    expect(activeSessions).toBe(0);

    // The rotated cookie is dead too, because reuse revoked every session.
    const again = await request(app).post('/api/v1/auth/refresh').set('Cookie', `bl_refresh=${rotatedCookie}`);
    expect(again.status).toBe(401);
  });

  it('rejects an expired refresh token and clears the cookie', async () => {
    const user = await User.findOne({ email });
    const expired = jwt.sign({ sub: String(user._id), jti: 'expired', type: 'refresh' }, process.env.JWT_REFRESH_SECRET, {
      expiresIn: '-1s',
    });

    const res = await request(app).post('/api/v1/auth/refresh').set('Cookie', `bl_refresh=${expired}`);
    expect(res.status).toBe(401);
    expect(res.headers['set-cookie'].join(';')).toContain('bl_refresh=;');
  });

  it('rejects malformed refresh cookies', async () => {
    const cases = ['not-a-jwt', 'a.b.c', jwt.sign({ sub: 'x', type: 'refresh' }, 'wrong-secret')];
    for (const value of cases) {
      const res = await request(app).post('/api/v1/auth/refresh').set('Cookie', `bl_refresh=${value}`);
      expect(res.status).toBe(401);
    }
  });

  it('rejects a request with no cookie', async () => {
    const res = await request(app).post('/api/v1/auth/refresh');
    expect(res.status).toBe(401);
  });

  it('rejects an invalid Origin on the cookie endpoint', async () => {
    const res = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', `bl_refresh=${rotatedCookie}`)
      .set('Origin', 'https://evil.example');
    expect(res.status).toBe(403);
    expect(res.body.message).toBe('Request origin not allowed');
  });

  it('accepts the configured client Origin', async () => {
    const res = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', `bl_refresh=${rotatedCookie}`)
      .set('Origin', 'http://localhost:5173');
    // Origin passes; token itself was revoked by the reuse test -> 401, never 403.
    expect(res.status).toBe(401);
    expect(res.body.message).not.toBe('Request origin not allowed');
  });
});

describe('POST /api/v1/auth/logout', () => {
  it('revokes the session, clears the cookie and is idempotent', async () => {
    const { email } = await registerUser('logout');
    const login = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD });
    const cookie = cookieValue(login.headers['set-cookie'], 'bl_refresh');

    const res = await request(app).post('/api/v1/auth/logout').set('Cookie', `bl_refresh=${cookie}`);
    expect(res.status).toBe(200);
    expect(res.headers['set-cookie'].join(';')).toContain('bl_refresh=;');

    const afterLogout = await request(app).post('/api/v1/auth/refresh').set('Cookie', `bl_refresh=${cookie}`);
    expect(afterLogout.status).toBe(401);

    const again = await request(app).post('/api/v1/auth/logout');
    expect(again.status).toBe(200);
  });

  it('rejects an invalid Origin on logout', async () => {
    const res = await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', 'https://evil.example');
    expect(res.status).toBe(403);
  });
});

describe('PATCH /api/v1/auth/me', () => {
  let accessToken;
  let user;

  beforeAll(async () => {
    const { email } = await registerUser('profile');
    const res = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD });
    accessToken = res.body.data.accessToken;
    user = res.body.data.user;
  });

  it('updates name, bio and avatar', async () => {
    const res = await request(app)
      .patch('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Updated Name', bio: 'Hello there', avatar: 'https://example.com/a.png' });

    expect(res.status).toBe(200);
    expect(res.body.data.user.name).toBe('Updated Name');
    expect(res.body.data.user.bio).toBe('Hello there');
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
  });

  it('cannot modify email, role, account status or passwordHash', async () => {
    const res = await request(app)
      .patch('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name: 'Sneaky',
        email: 'attacker@evil.example',
        role: 'admin',
        isActive: false,
        isVerified: true,
        passwordHash: 'forged',
      });

    expect(res.status).toBe(200);

    const dbUser = await User.findById(user._id).select('+passwordHash');
    expect(dbUser.email).toBe(user.email);
    expect(dbUser.role).toBe('user');
    expect(dbUser.isActive).toBe(true);
    expect(dbUser.isVerified).toBe(false);
    expect(dbUser.passwordHash).not.toBe('forged');
  });

  it('rejects avatar URLs with unsupported protocols', async () => {
    for (const avatar of ['javascript:alert(1)', 'data:text/html,<script>', 'file:///etc/passwd', 'ftp://x']) {
      const res = await request(app)
        .patch('/api/v1/auth/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ avatar });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Validation failed');
    }
  });

  it('rejects an empty update and unauthenticated requests', async () => {
    const empty = await request(app)
      .patch('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({});
    expect(empty.status).toBe(400);

    const unauthenticated = await request(app).patch('/api/v1/auth/me').send({ name: 'X' });
    expect(unauthenticated.status).toBe(401);
  });
});
