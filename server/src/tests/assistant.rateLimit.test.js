import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { initTestApp } from './testApp.js';

// Must be set before app.js is imported (inside beforeAll below).
process.env.ASSISTANT_RATE_LIMIT_ENABLED = '1';
process.env.ASSISTANT_RATE_LIMIT_MAX = '3';

let app;
let cleanup;
let token;

beforeAll(async () => {
  ({ app, cleanup } = await initTestApp());
  const registered = await request(app).post('/api/v1/auth/register').send({
    name: 'Assistant Rate User',
    email: `assist-rate-${Date.now()}@example.com`,
    password: 'supersecret1',
  });
  expect(registered.status).toBe(201);
  token = registered.body.data.accessToken;
});

afterAll(async () => {
  await cleanup();
});

describe('assistant rate limiting', () => {
  it('returns 429 after the configured number of messages', async () => {
    const send = () =>
      request(app)
        .post('/api/v1/assistant')
        .set('Authorization', `Bearer ${token}`)
        .send({ message: 'show my requests' });

    expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(200);

    const fourth = await send();
    expect(fourth.status).toBe(429);
    expect(fourth.body.success).toBe(false);
    expect(fourth.body.message).toMatch(/too many assistant messages/i);
    expect(fourth.headers['ratelimit-limit']).toBeDefined();
  });
});
