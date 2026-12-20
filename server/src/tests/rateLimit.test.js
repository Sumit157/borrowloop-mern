import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { initTestApp } from './testApp.js';

// Must be set before app.js is imported (inside beforeAll below).
process.env.AUTH_RATE_LIMIT_ENABLED = '1';
process.env.AUTH_RATE_LIMIT_MAX = '3';

let app;
let cleanup;

beforeAll(async () => {
  ({ app, cleanup } = await initTestApp());
});

afterAll(async () => {
  await cleanup();
});

describe('auth rate limiting', () => {
  it('returns 429 after the configured number of attempts', async () => {
    const email = `rate-${Date.now()}@example.com`;

    // 1 register + 2 failed logins = 3 allowed requests in the window.
    const registered = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'Rate User', email, password: 'password123' });
    expect(registered.status).toBe(201);

    const first = await request(app).post('/api/v1/auth/login').send({ email, password: 'wrong-password-1' });
    expect(first.status).toBe(401);

    const second = await request(app).post('/api/v1/auth/login').send({ email, password: 'wrong-password-2' });
    expect(second.status).toBe(401);

    const third = await request(app).post('/api/v1/auth/login').send({ email, password: 'wrong-password-3' });
    expect(third.status).toBe(429);
    expect(third.body.success).toBe(false);
    expect(third.body.message).toMatch(/too many attempts/i);
    expect(third.headers['ratelimit-limit']).toBeDefined();
  });
});
