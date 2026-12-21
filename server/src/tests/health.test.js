import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../app.js';

describe('GET /api/v1/health', () => {
  it('returns the health payload without opening a port', async () => {
    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(typeof res.body.data.uptime).toBe('number');
    expect(Number.isNaN(Date.parse(res.body.data.timestamp))).toBe(false);
    expect(['connected', 'disconnected']).toContain(res.body.data.database);
  });

  it('reports liveness without depending on MongoDB', async () => {
    const res = await request(app).get('/api/v1/health/live');
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('ok');
  });

  it('reports readiness only when MongoDB is connected', async () => {
    const res = await request(app).get('/api/v1/health/ready');
    expect(res.status).toBe(503);
    expect(res.body.data).toEqual({ status: 'not_ready', database: 'disconnected' });
  });

  it('returns 404 with a consistent error shape for unknown routes', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('/api/v1/does-not-exist');
  });
});
