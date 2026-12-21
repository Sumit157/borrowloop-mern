import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { initTestApp } from './testApp.js';
import Notification from '../models/Notification.js';

let app;
let cleanup;

const PASSWORD = 'supersecret1';

function uniqueEmail(prefix = 'user') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
}

async function register(prefix = 'user') {
  const res = await request(app).post('/api/v1/auth/register').send({
    name: `${prefix} user`,
    email: uniqueEmail(prefix),
    password: PASSWORD,
  });
  expect(res.status).toBe(201);
  return { token: res.body.data.accessToken, userId: res.body.data.user._id };
}

async function createCommunity(token) {
  const res = await request(app)
    .post('/api/v1/communities')
    .set('Authorization', `Bearer ${token}`)
    .send({
      name: `Community ${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'campus',
      city: 'Pune',
      area: 'Kothrud',
    });
  expect(res.status).toBe(201);
  return res.body.data.community._id;
}

async function joinCommunity(token, communityId) {
  const res = await request(app).post(`/api/v1/communities/${communityId}/join`).set('Authorization', `Bearer ${token}`);
  expect(res.status).toBe(201);
}

function dayOffset(offset) {
  return new Date(Date.now() + offset * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

async function seedNotification(recipient, overrides = {}) {
  return Notification.create({
    recipient,
    type: 'borrow_requested',
    title: 'Seed title',
    message: 'Seed message',
    ...overrides,
  });
}

function listNotifications(token, query = '') {
  return request(app).get(`/api/v1/notifications${query}`).set('Authorization', `Bearer ${token}`);
}

async function runFullLifecycle() {
  const lender = await register('lender');
  const borrower = await register('borrower');
  const communityId = await createCommunity(lender.token);
  await joinCommunity(borrower.token, communityId);

  const itemRes = await request(app)
    .post('/api/v1/items')
    .set('Authorization', `Bearer ${lender.token}`)
    .send({
      title: 'Ladder',
      description: 'Aluminium ladder 3m',
      category: 'tools',
      community: communityId,
      condition: 'good',
      city: 'Pune',
      area: 'Kothrud',
      pricing: 'free',
      visibility: 'community',
      startDate: dayOffset(-1),
      endDate: dayOffset(10),
    });
  expect(itemRes.status).toBe(201);
  const itemId = itemRes.body.data.item._id;

  const created = await request(app)
    .post('/api/v1/borrow-requests')
    .set('Authorization', `Bearer ${borrower.token}`)
    .send({ item: itemId, startDate: dayOffset(2), endDate: dayOffset(4) });
  expect(created.status).toBe(201);
  const id = created.body.data.request._id;

  const act = (token, action) =>
    request(app).patch(`/api/v1/borrow-requests/${id}/${action}`).set('Authorization', `Bearer ${token}`);

  expect((await act(lender.token, 'approve')).status).toBe(200);
  expect((await act(borrower.token, 'handover')).status).toBe(200);
  expect((await act(lender.token, 'handover')).status).toBe(200);
  expect((await act(borrower.token, 'return')).status).toBe(200);
  expect((await act(lender.token, 'return')).status).toBe(200);

  return { lender, borrower, requestId: id };
}

beforeAll(async () => {
  ({ app, cleanup } = await initTestApp());
});

afterAll(async () => {
  if (cleanup) await cleanup();
});

describe('auth and access', () => {
  it('rejects every notifications route without a token', async () => {
    const routes = [
      request(app).get('/api/v1/notifications'),
      request(app).patch('/api/v1/notifications/read-all'),
      request(app).patch('/api/v1/notifications/653f11111111111111111111/read'),
    ];
    const results = await Promise.all(routes);
    for (const res of results) expect(res.status).toBe(401);
  });

  it('has no client-facing create endpoint', async () => {
    const { token } = await register('creator');
    const res = await request(app)
      .post('/api/v1/notifications')
      .set('Authorization', `Bearer ${token}`)
      .send({ recipient: 'x', type: 'borrow_approved', title: 'spoof', message: 'spoof' });
    expect(res.status).toBe(404);
    expect(await Notification.countDocuments({ title: 'spoof' })).toBe(0);
  });

  it('rejects a malformed notification id with 400', async () => {
    const { token } = await register('badid');
    const res = await request(app).patch('/api/v1/notifications/not-an-id/read').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Validation failed');
  });
});

describe('lifecycle notification recipients', () => {
  it('notifies the exact counter-party for every event in order', async () => {
    const { lender, borrower } = await runFullLifecycle();

    const rows = await Notification.find({
      recipient: { $in: [lender.userId, borrower.userId] },
      type: { $in: ['borrow_requested', 'borrow_approved', 'handover_confirmed', 'borrowed', 'return_requested', 'completed'] },
    }).sort({ createdAt: 1 });

    const sequence = rows.map((n) => `${n.type}:${String(n.recipient)}`);
    expect(sequence).toEqual([
      `borrow_requested:${lender.userId}`, // create -> lender
      `borrow_approved:${borrower.userId}`, // approve -> borrower
      `handover_confirmed:${lender.userId}`, // 1st handover -> other party
      `borrowed:${borrower.userId}`, // 2nd handover -> first confirmer's counter-party
      `return_requested:${lender.userId}`, // 1st return -> other party
      `completed:${borrower.userId}`, // 2nd return -> counter-party
    ]);

    // Each row links back to the request for deep-linking.
    for (const row of rows) expect(row.relatedRequest).toBeTruthy();
  });

  it('notifies the borrower about rejection, the lender about cancellation', async () => {
    const lender = await register('lender');
    const borrower = await register('borrower');
    const communityId = await createCommunity(lender.token);
    await joinCommunity(borrower.token, communityId);
    const itemRes = await request(app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${lender.token}`)
      .send({
        title: 'Mixer',
        description: 'Hand mixer',
        category: 'kitchen',
        community: communityId,
        condition: 'good',
        city: 'Pune',
        area: 'Kothrud',
        pricing: 'free',
        visibility: 'community',
        startDate: dayOffset(-1),
        endDate: dayOffset(10),
      });
    const itemId = itemRes.body.data.item._id;

    const first = await request(app)
      .post('/api/v1/borrow-requests')
      .set('Authorization', `Bearer ${borrower.token}`)
      .send({ item: itemId, startDate: dayOffset(2), endDate: dayOffset(4) });
    const firstId = first.body.data.request._id;
    expect(
      (await request(app).patch(`/api/v1/borrow-requests/${firstId}/reject`).set('Authorization', `Bearer ${lender.token}`)).status
    ).toBe(200);
    expect(await Notification.findOne({ recipient: borrower.userId, type: 'borrow_rejected' })).not.toBeNull();

    const second = await request(app)
      .post('/api/v1/borrow-requests')
      .set('Authorization', `Bearer ${borrower.token}`)
      .send({ item: itemId, startDate: dayOffset(6), endDate: dayOffset(8) });
    expect(
      (await request(app).patch(`/api/v1/borrow-requests/${second.body.data.request._id}/cancel`).set('Authorization', `Bearer ${borrower.token}`)).status
    ).toBe(200);
    expect(await Notification.findOne({ recipient: lender.userId, type: 'borrow_cancelled' })).not.toBeNull();
  });
});

describe('GET /api/v1/notifications', () => {
  it('lists only the caller notifications newest-first with unreadCount', async () => {
    const me = await register('mine');
    const stranger = await register('stranger');
    await seedNotification(stranger.userId, { title: 'Not mine' });
    const older = await seedNotification(me.userId, { title: 'Older' });
    await new Promise((resolve) => setTimeout(resolve, 10));
    await seedNotification(me.userId, { title: 'Newer' });

    const res = await listNotifications(me.token);
    expect(res.status).toBe(200);
    const { notifications, unreadCount, total, page, limit, pages } = res.body.data;
    expect(notifications).toHaveLength(2);
    expect(notifications[0].title).toBe('Newer');
    expect(notifications[1].title).toBe('Older');
    expect(unreadCount).toBe(2);
    expect(total).toBe(2);
    expect(page).toBe(1);
    expect(limit).toBe(12);
    expect(pages).toBe(1);
    expect(notifications.every((n) => String(n.recipient) === String(me.userId))).toBe(true);
    expect(older.isRead).toBe(false);
  });

  it('paginates and rejects out-of-range limits with 400', async () => {
    const me = await register('pager');
    for (let i = 0; i < 3; i += 1) await seedNotification(me.userId, { title: `N${i}` });

    const page1 = await listNotifications(me.token, '?page=1&limit=2');
    expect(page1.body.data.notifications).toHaveLength(2);
    expect(page1.body.data).toMatchObject({ total: 3, pages: 2 });

    const page2 = await listNotifications(me.token, '?page=2&limit=2');
    expect(page2.body.data.notifications).toHaveLength(1);

    const bad = await listNotifications(me.token, '?limit=500');
    expect(bad.status).toBe(400);
  });
});

describe('marking read', () => {
  it('marks one notification read, idempotently', async () => {
    const me = await register('reader');
    const notif = await seedNotification(me.userId);

    const res = await request(app).patch(`/api/v1/notifications/${notif._id}/read`).set('Authorization', `Bearer ${me.token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.notification.isRead).toBe(true);

    const again = await request(app).patch(`/api/v1/notifications/${notif._id}/read`).set('Authorization', `Bearer ${me.token}`);
    expect(again.status).toBe(200);
    expect(again.body.data.notification.isRead).toBe(true);

    const list = await listNotifications(me.token);
    expect(list.body.data.unreadCount).toBe(0);
  });

  it("returns 404 when touching someone else's notification", async () => {
    const me = await register('victim');
    const attacker = await register('attacker');
    const notif = await seedNotification(me.userId);

    const res = await request(app).patch(`/api/v1/notifications/${notif._id}/read`).set('Authorization', `Bearer ${attacker.token}`);
    expect(res.status).toBe(404);
    expect((await Notification.findById(notif._id)).isRead).toBe(false);
  });

  it('marks all of the caller notifications read and no one else’s', async () => {
    const me = await register('allreader');
    const stranger = await register('other2');
    await seedNotification(me.userId);
    await seedNotification(me.userId);
    await seedNotification(stranger.userId);

    const res = await request(app).patch('/api/v1/notifications/read-all').set('Authorization', `Bearer ${me.token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.updated).toBe(2);

    const again = await request(app).patch('/api/v1/notifications/read-all').set('Authorization', `Bearer ${me.token}`);
    expect(again.body.data.updated).toBe(0);

    expect((await Notification.countDocuments({ recipient: stranger.userId, isRead: false }))).toBe(1);
  });

  it('returns 404 for a well-formed but unknown id', async () => {
    const { token } = await register('ghost');
    const res = await request(app).patch('/api/v1/notifications/653f22222222222222222222/read').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(404);
  });
});
