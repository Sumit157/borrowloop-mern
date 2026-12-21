import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { initTestApp } from './testApp.js';
import Item from '../models/Item.js';
import BorrowRequest from '../models/BorrowRequest.js';
import Notification from '../models/Notification.js';
import { releaseReservation } from '../utils/borrowRules.js';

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
  const res = await request(app)
    .post(`/api/v1/communities/${communityId}/join`)
    .set('Authorization', `Bearer ${token}`);
  expect(res.status).toBe(201);
}

function dayOffset(offset) {
  return new Date(Date.now() + offset * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function baseItem(communityId, overrides = {}) {
  return {
    title: 'Cordless Drill Bosch',
    description: '18V drill with two batteries and a charger',
    category: 'tools',
    community: communityId,
    condition: 'good',
    city: 'Pune',
    area: 'Kothrud',
    pricing: 'free',
    visibility: 'community',
    startDate: dayOffset(-1),
    endDate: dayOffset(10),
    borrowingRules: 'Return charged',
    ...overrides,
  };
}

// Lender owns the listing; borrower is a community member who can see it.
async function fixture(overrides = {}) {
  const lender = await register('lender');
  const borrower = await register('borrower');
  const communityId = await createCommunity(lender.token);
  await joinCommunity(borrower.token, communityId);
  const res = await request(app)
    .post('/api/v1/items')
    .set('Authorization', `Bearer ${lender.token}`)
    .send(baseItem(communityId, overrides));
  expect(res.status).toBe(201);
  return { lender, borrower, communityId, item: res.body.data.item };
}

async function addBorrower(communityId, prefix = 'borrower2') {
  const borrower = await register(prefix);
  await joinCommunity(borrower.token, communityId);
  return borrower;
}

function postRequest(token, body) {
  return request(app).post('/api/v1/borrow-requests').set('Authorization', `Bearer ${token}`).send(body);
}

async function createRequest(borrower, itemId, startDate, endDate) {
  const res = await postRequest(borrower.token, { item: itemId, startDate, endDate });
  expect(res.status).toBe(201);
  return res.body.data.request;
}

function act(token, id, action) {
  return request(app).patch(`/api/v1/borrow-requests/${id}/${action}`).set('Authorization', `Bearer ${token}`);
}

function getDetail(token, id) {
  return request(app).get(`/api/v1/borrow-requests/${id}`).set('Authorization', `Bearer ${token}`);
}

async function rangesFor(itemId, requestId) {
  const item = await Item.findById(itemId);
  return (item.reservedRanges ?? []).filter((r) => String(r.request) === String(requestId));
}

async function approveAndReach(lender, borrower, id, status) {
  expect((await act(lender.token, id, 'approve')).status).toBe(200);
  if (status === 'approved') return;
  expect((await act(borrower.token, id, 'handover')).status).toBe(200); // handover_confirmed
  if (status === 'handover_confirmed') return;
  expect((await act(lender.token, id, 'handover')).status).toBe(200); // borrowed
  if (status === 'borrowed') return;
  expect((await act(borrower.token, id, 'return')).status).toBe(200); // return_requested
}

beforeAll(async () => {
  ({ app, cleanup } = await initTestApp());
});

afterAll(async () => {
  if (cleanup) await cleanup();
});

describe('auth requirements', () => {
  it('rejects every borrow-requests route without a token', async () => {
    const id = '653f11111111111111111111';
    const routes = [
      request(app).post('/api/v1/borrow-requests').send({}),
      request(app).get('/api/v1/borrow-requests/sent'),
      request(app).get('/api/v1/borrow-requests/received'),
      request(app).get(`/api/v1/borrow-requests/${id}`),
      ...['approve', 'reject', 'cancel', 'handover', 'return', 'dispute'].map((action) =>
        request(app).patch(`/api/v1/borrow-requests/${id}/${action}`)
      ),
    ];
    const results = await Promise.all(routes);
    for (const res of results) expect(res.status).toBe(401);
  });

  it('rejects a malformed token', async () => {
    const res = await request(app).get('/api/v1/borrow-requests/sent').set('Authorization', 'Bearer not-a-jwt');
    expect(res.status).toBe(401);
  });

  it('rejects malformed ids with 400 and an errors array', async () => {
    const { token } = await register('badid');
    const res = await request(app).get('/api/v1/borrow-requests/not-an-id').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Validation failed');
    expect(Array.isArray(res.body.errors)).toBe(true);
  });
});

describe('POST /api/v1/borrow-requests', () => {
  it('creates a pending request with server-set lender, borrower and agreedAmount 0', async () => {
    const { lender, borrower, item } = await fixture();
    const created = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));

    expect(created.status).toBe('pending');
    expect(created.lender._id).toBe(lender.userId);
    expect(created.borrower._id).toBe(borrower.userId);
    expect(created.agreedAmount).toBe(0);
    expect(created.handoverConfirmedByBorrower).toBe(false);
    expect(created.handoverConfirmedByLender).toBe(false);
    expect(created.returnConfirmedByBorrower).toBe(false);
    expect(created.returnConfirmedByLender).toBe(false);
  });

  it('computes agreedAmount at creation for paid per-day listings (D5)', async () => {
    const { borrower, item } = await fixture({ pricing: 'paid', amount: 10, unit: 'day' });
    // 3 inclusive days at 10/day = 30
    const created = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    expect(created.agreedAmount).toBe(30);
  });

  it('computes agreedAmount in whole weeks for paid per-week listings', async () => {
    const { borrower, item } = await fixture({ pricing: 'paid', amount: 50, unit: 'week' });
    // 8 inclusive days = ceil(8/7) = 2 weeks at 50 = 100
    const created = await createRequest(borrower, item._id, dayOffset(2), dayOffset(9));
    expect(created.agreedAmount).toBe(100);
  });

  it('ignores client-supplied lender, status and agreedAmount (server is authority)', async () => {
    const { lender, borrower, item } = await fixture();
    const res = await postRequest(borrower.token, {
      item: item._id,
      startDate: dayOffset(2),
      endDate: dayOffset(4),
      lender: lender.userId,
      borrower: lender.userId,
      status: 'approved',
      agreedAmount: 99999,
    });
    expect(res.status).toBe(201);
    expect(res.body.data.request.status).toBe('pending');
    expect(res.body.data.request.lender._id).toBe(lender.userId);
    expect(res.body.data.request.borrower._id).toBe(borrower.userId);
    expect(res.body.data.request.agreedAmount).toBe(0);
  });

  it('forbids requesting your own listing with 403', async () => {
    const { lender, item } = await fixture();
    const res = await postRequest(lender.token, { item: item._id, startDate: dayOffset(2), endDate: dayOffset(4) });
    expect(res.status).toBe(403);
    expect(res.body.message).toBe('You cannot request your own listing');
  });

  it('returns 404 for an item the borrower cannot see (never leaks existence)', async () => {
    const { lender, item } = await fixture(); // borrower not created: item is community-only
    const outsider = await register('outsider');
    const res = await postRequest(outsider.token, { item: item._id, startDate: dayOffset(2), endDate: dayOffset(4) });
    expect(res.status).toBe(404);
    expect(res.body.message).toBe('Item not found');
    expect(lender.userId).toBeTruthy();
  });

  it('returns 409 for an archived listing (D6)', async () => {
    const { lender, borrower, item } = await fixture();
    const archived = await request(app).delete(`/api/v1/items/${item._id}`).set('Authorization', `Bearer ${lender.token}`);
    expect(archived.status).toBe(200);
    const res = await postRequest(borrower.token, { item: item._id, startDate: dayOffset(2), endDate: dayOffset(4) });
    expect(res.status).toBe(409);
  });

  it('returns 409 when the listing is not available', async () => {
    const { borrower, item } = await fixture();
    await Item.updateOne({ _id: item._id }, { $set: { status: 'reserved' } });
    const res = await postRequest(borrower.token, { item: item._id, startDate: dayOffset(2), endDate: dayOffset(4) });
    expect(res.status).toBe(409);
    expect(res.body.message).toBe('This listing is not available');
  });

  it('returns 400 when dates fall outside the availability window (D3)', async () => {
    const { borrower, item } = await fixture(); // window: -1 .. +10 days
    const res = await postRequest(borrower.token, { item: item._id, startDate: dayOffset(2), endDate: dayOffset(20) });
    expect(res.status).toBe(400);
    expect(res.body.message).toContain('availability window');
  });

  it('returns 400 for reversed or past dates but allows starting today (D4)', async () => {
    const { borrower, item } = await fixture();
    const reversed = await postRequest(borrower.token, { item: item._id, startDate: dayOffset(4), endDate: dayOffset(2) });
    expect(reversed.status).toBe(400);

    const past = await postRequest(borrower.token, { item: item._id, startDate: dayOffset(-2), endDate: dayOffset(4) });
    expect(past.status).toBe(400);

    const today = await postRequest(borrower.token, { item: item._id, startDate: dayOffset(0), endDate: dayOffset(3) });
    expect(today.status).toBe(201);
  });

  it('rejects a duplicate pending request with 409 (partial unique index)', async () => {
    const { borrower, item } = await fixture();
    expect((await createRequest(borrower, item._id, dayOffset(2), dayOffset(4))).status).toBe('pending');
    const res = await postRequest(borrower.token, { item: item._id, startDate: dayOffset(5), endDate: dayOffset(7) });
    expect(res.status).toBe(409);
    expect(res.body.message).toContain('pending request');
  });

  it('allows a new request once the previous one leaves pending', async () => {
    const { borrower, item } = await fixture();
    const first = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    expect((await act(borrower.token, first._id, 'cancel')).status).toBe(200);
    const res = await postRequest(borrower.token, { item: item._id, startDate: dayOffset(5), endDate: dayOffset(7) });
    expect(res.status).toBe(201);
  });

  it('serializes concurrent duplicate creates: exactly one 201 and one 409', async () => {
    const { borrower, item } = await fixture();
    const [a, b] = await Promise.allSettled([
      postRequest(borrower.token, { item: item._id, startDate: dayOffset(2), endDate: dayOffset(4) }),
      postRequest(borrower.token, { item: item._id, startDate: dayOffset(2), endDate: dayOffset(4) }),
    ]);
    const statuses = [a.value.status, b.value.status].sort();
    expect(statuses).toEqual([201, 409]);
    expect(await BorrowRequest.countDocuments({ item: item._id, borrower: borrower.userId, status: 'pending' })).toBe(1);
  });

  it('notifies the lender about a new request', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    const notif = await Notification.findOne({ recipient: lender.userId, type: 'borrow_requested', relatedRequest: req._id });
    expect(notif).not.toBeNull();
    expect(notif.isRead).toBe(false);
  });
});

describe('GET /sent and /received', () => {
  it('returns only the caller-side requests with pagination metadata', async () => {
    const { lender, borrower, communityId, item } = await fixture();
    const other = await addBorrower(communityId, 'other');
    await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    await createRequest(other, item._id, dayOffset(6), dayOffset(8));

    const sent = await request(app).get('/api/v1/borrow-requests/sent').set('Authorization', `Bearer ${borrower.token}`);
    expect(sent.status).toBe(200);
    expect(sent.body.data.requests).toHaveLength(1);
    expect(sent.body.data.requests[0].borrower._id).toBe(borrower.userId);
    expect(sent.body.data).toMatchObject({ page: 1, limit: 12, total: 1, pages: 1 });

    const received = await request(app).get('/api/v1/borrow-requests/received').set('Authorization', `Bearer ${lender.token}`);
    expect(received.status).toBe(200);
    expect(received.body.data.requests).toHaveLength(2);

    const stranger = await register('stranger');
    const empty = await request(app).get('/api/v1/borrow-requests/received').set('Authorization', `Bearer ${stranger.token}`);
    expect(empty.body.data.requests).toHaveLength(0);
    expect(empty.body.data.total).toBe(0);
  });

  it('filters by status and item and paginates', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    await act(lender.token, req._id, 'approve');

    const approved = await request(app)
      .get('/api/v1/borrow-requests/sent?status=approved')
      .set('Authorization', `Bearer ${borrower.token}`);
    expect(approved.body.data.requests).toHaveLength(1);

    const pending = await request(app)
      .get('/api/v1/borrow-requests/sent?status=pending')
      .set('Authorization', `Bearer ${borrower.token}`);
    expect(pending.body.data.requests).toHaveLength(0);

    const byItem = await request(app)
      .get(`/api/v1/borrow-requests/sent?item=${item._id}&limit=1&page=1`)
      .set('Authorization', `Bearer ${borrower.token}`);
    expect(byItem.body.data.requests).toHaveLength(1);
    expect(byItem.body.data).toMatchObject({ page: 1, limit: 1, total: 1, pages: 1 });
  });

  it('rejects an invalid status filter with 400', async () => {
    const { token } = await register('badfilter');
    const res = await request(app).get('/api/v1/borrow-requests/sent?status=banana').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(400);
  });

  it('shows the effective overdue status in lists without persisting it', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    await approveAndReach(lender, borrower, req._id, 'borrowed');
    // Age the request past its end date directly.
    await BorrowRequest.updateOne(
      { _id: req._id },
      { $set: { requestedStartDate: new Date(Date.now() - 5 * 86400000), requestedEndDate: new Date(Date.now() - 86400000) } }
    );

    const sent = await request(app).get('/api/v1/borrow-requests/sent').set('Authorization', `Bearer ${borrower.token}`);
    expect(sent.body.data.requests[0].status).toBe('overdue');

    // List is read-only: nothing persisted, no notification yet.
    expect((await BorrowRequest.findById(req._id)).status).toBe('borrowed');
    expect(await Notification.countDocuments({ type: 'overdue', relatedRequest: req._id })).toBe(0);
  });
});

describe('GET /:id detail', () => {
  it('lets either participant read the request with populated parties and item', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));

    const asBorrower = await getDetail(borrower.token, req._id);
    expect(asBorrower.status).toBe(200);
    expect(asBorrower.body.data.request.item.title).toBe(item.title);

    const asLender = await getDetail(lender.token, req._id);
    expect(asLender.status).toBe(200);
    expect(asLender.body.data.request.borrower._id).toBe(borrower.userId);
  });

  it('returns 404 to outsiders for detail and every action (no existence leak)', async () => {
    const { borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    const outsider = await register('outsider2');

    expect((await getDetail(outsider.token, req._id)).status).toBe(404);
    for (const action of ['approve', 'reject', 'cancel', 'handover', 'return', 'dispute']) {
      const res = await act(outsider.token, req._id, action);
      expect(res.status).toBe(404);
    }
  });

  it('returns 404 for an unknown but well-formed id', async () => {
    const { token } = await register('ghost');
    const res = await getDetail(token, '653f22222222222222222222');
    expect(res.status).toBe(404);
  });
});

describe('approve', () => {
  it('lets only the lender approve a pending request and claims the reservation', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));

    const wrongRole = await act(borrower.token, req._id, 'approve');
    expect(wrongRole.status).toBe(403);

    const res = await act(lender.token, req._id, 'approve');
    expect(res.status).toBe(200);
    expect(res.body.data.request.status).toBe('approved');
    expect(res.body.data.request.approvedAt).toBeTruthy();

    const ranges = await rangesFor(item._id, req._id);
    expect(ranges).toHaveLength(1);
    expect(new Date(ranges[0].start).toISOString().slice(0, 10)).toBe(dayOffset(2));
    expect(new Date(ranges[0].end).toISOString().slice(0, 10)).toBe(dayOffset(4));
  });

  it('rejects approval with 409 when dates already ended', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    await BorrowRequest.updateOne(
      { _id: req._id },
      { $set: { requestedEndDate: new Date(Date.now() - 86400000) } }
    );
    const res = await act(lender.token, req._id, 'approve');
    expect(res.status).toBe(409);
    expect(res.body.message).toContain('dates have passed');
    expect(await rangesFor(item._id, req._id)).toHaveLength(0);
  });

  it('rejects approval on an archived listing (D6)', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    await request(app).delete(`/api/v1/items/${item._id}`).set('Authorization', `Bearer ${lender.token}`);
    const res = await act(lender.token, req._id, 'approve');
    expect(res.status).toBe(409);
    expect(res.body.message).toContain('archived');
  });

  it('rejects approval with 409 for an overlapping reservation, allows adjacent dates', async () => {
    const { lender, borrower, communityId, item } = await fixture();
    const borrower2 = await addBorrower(communityId);
    const first = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    expect((await act(lender.token, first._id, 'approve')).status).toBe(200);

    // Overlap (D2 inclusive: starts on the day the other reservation ends).
    const overlapping = await createRequest(borrower2, item._id, dayOffset(4), dayOffset(6));
    const conflict = await act(lender.token, overlapping._id, 'approve');
    expect(conflict.status).toBe(409);
    expect(conflict.body.message).toContain('already reserved');
    expect((await BorrowRequest.findById(overlapping._id)).status).toBe('pending');
    expect(await rangesFor(item._id, overlapping._id)).toHaveLength(0);
    // borrower2 cannot hold two pending requests: clear the loser first.
    expect((await act(borrower2.token, overlapping._id, 'cancel')).status).toBe(200);

    // Strictly after the first range: no overlap.
    const adjacent = await createRequest(borrower2, item._id, dayOffset(5), dayOffset(7));
    expect((await act(lender.token, adjacent._id, 'approve')).status).toBe(200);
    expect(await rangesFor(item._id, adjacent._id)).toHaveLength(1);
  });

  it('is idempotent for a double approve: one range, one notification', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    expect((await act(lender.token, req._id, 'approve')).status).toBe(200);
    const second = await act(lender.token, req._id, 'approve');
    expect(second.status).toBe(200);
    expect(second.body.data.request.status).toBe('approved');
    expect(await rangesFor(item._id, req._id)).toHaveLength(1);
    expect(await Notification.countDocuments({ type: 'borrow_approved', relatedRequest: req._id })).toBe(1);
  });

  it('returns 409 when approving from a non-pending state', async () => {
    const { lender, borrower, item } = await fixture();
    const rejected = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    await act(lender.token, rejected._id, 'reject');
    expect((await act(lender.token, rejected._id, 'approve')).status).toBe(409);

    const cancelled = await createRequest(borrower, item._id, dayOffset(5), dayOffset(7));
    await act(borrower.token, cancelled._id, 'cancel');
    expect((await act(lender.token, cancelled._id, 'approve')).status).toBe(409);
  });

  it('notifies the borrower on approval', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    await act(lender.token, req._id, 'approve');
    const notif = await Notification.findOne({ recipient: borrower.userId, type: 'borrow_approved', relatedRequest: req._id });
    expect(notif).not.toBeNull();
  });

  it('does not notify the borrower when the overlap claim fails (rollback)', async () => {
    const { lender, borrower, communityId, item } = await fixture();
    const borrower2 = await addBorrower(communityId);
    const winner = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    const loser = await createRequest(borrower2, item._id, dayOffset(3), dayOffset(5));
    expect((await act(lender.token, winner._id, 'approve')).status).toBe(200);

    const res = await act(lender.token, loser._id, 'approve');
    expect(res.status).toBe(409);

    // Zero side effects for the failed transition.
    expect((await BorrowRequest.findById(loser._id)).status).toBe('pending');
    expect(await rangesFor(item._id, loser._id)).toHaveLength(0);
    expect(await Notification.countDocuments({ type: 'borrow_approved', relatedRequest: loser._id })).toBe(0);
    expect(await Notification.countDocuments({ type: 'borrow_rejected', relatedRequest: loser._id })).toBe(0);
  });

  it('succeeds even when notification persistence fails', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    const spy = vi.spyOn(Notification, 'create').mockRejectedValueOnce(new Error('notification store down'));

    const res = await act(lender.token, req._id, 'approve');
    expect(res.status).toBe(200);
    expect((await BorrowRequest.findById(req._id)).status).toBe('approved');
    expect(await rangesFor(item._id, req._id)).toHaveLength(1);
    spy.mockRestore();
  });
});

describe('reject', () => {
  it('lets only the lender reject and notifies the borrower', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));

    expect((await act(borrower.token, req._id, 'reject')).status).toBe(403);
    const res = await act(lender.token, req._id, 'reject');
    expect(res.status).toBe(200);
    expect(res.body.data.request.status).toBe('rejected');
    expect(res.body.data.request.rejectedAt).toBeTruthy();
    expect(await Notification.findOne({ recipient: borrower.userId, type: 'borrow_rejected', relatedRequest: req._id })).not.toBeNull();
  });

  it('releases an orphan reservation range as compensation (idempotent)', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    // Simulate a crash-leaked range from a standalone-mode approval.
    await Item.updateOne(
      { _id: item._id },
      { $addToSet: { reservedRanges: { start: dayOffset(2), end: dayOffset(4), request: req._id } } }
    );
    expect((await act(lender.token, req._id, 'reject')).status).toBe(200);
    expect(await rangesFor(item._id, req._id)).toHaveLength(0);

    // Cleanup is idempotent and safe to retry.
    await releaseReservation(item._id, req._id);
    await releaseReservation(item._id, req._id);
    expect(await rangesFor(item._id, req._id)).toHaveLength(0);
  });

  it('returns 409 when rejecting from a non-pending state', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    await act(lender.token, req._id, 'approve');
    expect((await act(lender.token, req._id, 'reject')).status).toBe(409);
  });

  it('returns 404 to the borrower and 403 to the lender is impossible: lender is the actor', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    // Borrower is a participant but wrong role -> 403, not 404.
    expect((await act(borrower.token, req._id, 'reject')).status).toBe(403);
    expect(lender.userId).toBeTruthy();
  });
});

describe('cancel (D1: pending + approved before handover)', () => {
  it('lets only the borrower cancel a pending request and notifies the lender', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));

    expect((await act(lender.token, req._id, 'cancel')).status).toBe(403);
    const res = await act(borrower.token, req._id, 'cancel');
    expect(res.status).toBe(200);
    expect(res.body.data.request.status).toBe('cancelled');
    expect(await Notification.findOne({ recipient: lender.userId, type: 'borrow_cancelled', relatedRequest: req._id })).not.toBeNull();
  });

  it('lets the borrower cancel an approved request and releases the range', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    expect((await act(lender.token, req._id, 'approve')).status).toBe(200);
    expect(await rangesFor(item._id, req._id)).toHaveLength(1);

    const res = await act(borrower.token, req._id, 'cancel');
    expect(res.status).toBe(200);
    expect(res.body.data.request.status).toBe('cancelled');
    expect(await rangesFor(item._id, req._id)).toHaveLength(0);
  });

  it('blocks cancel once any handover confirmation exists', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    await act(lender.token, req._id, 'approve');
    expect((await act(borrower.token, req._id, 'handover')).status).toBe(200); // handover_confirmed

    const res = await act(borrower.token, req._id, 'cancel');
    expect(res.status).toBe(409);
    expect((await BorrowRequest.findById(req._id)).status).toBe('handover_confirmed');
    expect(await rangesFor(item._id, req._id)).toHaveLength(1);
  });

  it('returns 409 when cancelling from terminal or in-possession states', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    await act(lender.token, req._id, 'approve');
    await approveAndReach(lender, borrower, req._id, 'borrowed');
    expect((await act(borrower.token, req._id, 'cancel')).status).toBe(409);
  });
});

describe('two-party handover', () => {
  it('requires both confirmations to reach borrowed, in either order', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    await act(lender.token, req._id, 'approve');

    // Lender confirms first this time.
    expect((await act(lender.token, req._id, 'handover')).status).toBe(200);
    let fresh = await getDetail(borrower.token, req._id);
    expect(fresh.body.data.request.status).toBe('handover_confirmed');
    expect(fresh.body.data.request.handoverConfirmedByLender).toBe(true);
    expect(fresh.body.data.request.handoverConfirmedByBorrower).toBe(false);

    const second = await act(borrower.token, req._id, 'handover');
    expect(second.status).toBe(200);
    expect(second.body.data.request.status).toBe('borrowed');
    expect(second.body.data.request.handoverAt).toBeTruthy();
    expect(second.body.data.request.handoverConfirmedByBorrower).toBe(true);
  });

  it('blocks a duplicate confirmation by the same party with 409', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    await act(lender.token, req._id, 'approve');
    expect((await act(borrower.token, req._id, 'handover')).status).toBe(200);
    const dup = await act(borrower.token, req._id, 'handover');
    expect(dup.status).toBe(409);
    expect(dup.body.message).toContain('already confirmed');
  });

  it('returns 409 when handover is attempted from pending', async () => {
    const { borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    expect((await act(borrower.token, req._id, 'handover')).status).toBe(409);
    expect((await act(borrower.token, req._id, 'return')).status).toBe(409);
  });

  it('notifies the counter-party on each confirmation', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    await act(lender.token, req._id, 'approve');
    await act(borrower.token, req._id, 'handover');
    expect(await Notification.findOne({ recipient: lender.userId, type: 'handover_confirmed', relatedRequest: req._id })).not.toBeNull();
    await act(lender.token, req._id, 'handover');
    expect(await Notification.findOne({ recipient: borrower.userId, type: 'borrowed', relatedRequest: req._id })).not.toBeNull();
  });
});

describe('two-party return', () => {
  it('reaches completed only after both return confirmations and releases the range', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    await approveAndReach(lender, borrower, req._id, 'borrowed');

    const first = await act(borrower.token, req._id, 'return');
    expect(first.status).toBe(200);
    expect(first.body.data.request.status).toBe('return_requested');
    expect(first.body.data.request.returnConfirmedByBorrower).toBe(true);
    expect(await rangesFor(item._id, req._id)).toHaveLength(1); // still in possession

    const dup = await act(borrower.token, req._id, 'return');
    expect(dup.status).toBe(409);

    const second = await act(lender.token, req._id, 'return');
    expect(second.status).toBe(200);
    expect(second.body.data.request.status).toBe('completed');
    expect(second.body.data.request.returnAt).toBeTruthy();
    expect(await rangesFor(item._id, req._id)).toHaveLength(0);
  });

  it('notifies both parties across the return flow', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    await approveAndReach(lender, borrower, req._id, 'borrowed');
    await act(borrower.token, req._id, 'return');
    expect(await Notification.findOne({ recipient: lender.userId, type: 'return_requested', relatedRequest: req._id })).not.toBeNull();
    await act(lender.token, req._id, 'return');
    expect(await Notification.findOne({ recipient: borrower.userId, type: 'completed', relatedRequest: req._id })).not.toBeNull();
  });

  it('returns 409 when the item has not reached borrowed yet', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    await act(lender.token, req._id, 'approve');
    await act(borrower.token, req._id, 'handover'); // handover_confirmed, not borrowed
    expect((await act(lender.token, req._id, 'return')).status).toBe(409);
  });
});

describe('dispute (D7: only in possession)', () => {
  it('lets either party dispute from borrowed and keeps the range reserved', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    await approveAndReach(lender, borrower, req._id, 'borrowed');

    const res = await act(borrower.token, req._id, 'dispute');
    expect(res.status).toBe(200);
    expect(res.body.data.request.status).toBe('disputed');
    expect(res.body.data.request.disputedAt).toBeTruthy();
    expect(await rangesFor(item._id, req._id)).toHaveLength(1);
    expect(await Notification.findOne({ recipient: lender.userId, type: 'disputed', relatedRequest: req._id })).not.toBeNull();
  });

  it('allows dispute from return_requested and overdue', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    await approveAndReach(lender, borrower, req._id, 'return_requested');
    expect((await act(lender.token, req._id, 'dispute')).status).toBe(200);

    const req2 = await createRequest(borrower, item._id, dayOffset(6), dayOffset(8));
    await approveAndReach(lender, borrower, req2._id, 'borrowed');
    await BorrowRequest.updateOne({ _id: req2._id }, { $set: { requestedEndDate: new Date(Date.now() - 86400000) } });
    expect((await act(borrower.token, req2._id, 'dispute')).status).toBe(200);
  });

  it('returns 409 from pending, approved and terminal states', async () => {
    const { lender, borrower, item } = await fixture();
    const pending = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    expect((await act(borrower.token, pending._id, 'dispute')).status).toBe(409);
    await act(lender.token, pending._id, 'approve');
    expect((await act(borrower.token, pending._id, 'dispute')).status).toBe(409); // approved, not yet in possession

    await act(borrower.token, pending._id, 'cancel'); // approved -> cancelled (D1)
    expect((await act(borrower.token, pending._id, 'dispute')).status).toBe(409);
  });
});

describe('lazy overdue transition (once, race-safe)', () => {
  async function overdueFixture() {
    const f = await fixture();
    const req = await createRequest(f.borrower, f.item._id, dayOffset(2), dayOffset(4));
    await approveAndReach(f.lender, f.borrower, req._id, 'borrowed');
    await BorrowRequest.updateOne(
      { _id: req._id },
      { $set: { requestedStartDate: new Date(Date.now() - 5 * 86400000), requestedEndDate: new Date(Date.now() - 86400000) } }
    );
    return { ...f, req };
  }

  it('persists overdue on first detail read and notifies the borrower exactly once', async () => {
    const { borrower, req } = await overdueFixture();
    const res = await getDetail(borrower.token, req._id);
    expect(res.status).toBe(200);
    expect(res.body.data.request.status).toBe('overdue');
    expect((await BorrowRequest.findById(req._id)).status).toBe('overdue');
    expect(await Notification.countDocuments({ type: 'overdue', relatedRequest: req._id })).toBe(1);
  });

  it('flips and notifies exactly once under concurrent reads', async () => {
    const { borrower, lender, req } = await overdueFixture();
    const results = await Promise.all([
      getDetail(borrower.token, req._id),
      getDetail(borrower.token, req._id),
      getDetail(lender.token, req._id),
      getDetail(lender.token, req._id),
      getDetail(borrower.token, req._id),
    ]);
    for (const res of results) {
      expect(res.status).toBe(200);
      expect(res.body.data.request.status).toBe('overdue');
    }
    expect(await Notification.countDocuments({ type: 'overdue', relatedRequest: req._id })).toBe(1);
    expect((await BorrowRequest.findById(req._id)).status).toBe('overdue');
  });

  it('keeps overdue sticky through the return flow: flags still gate completion', async () => {
    const { lender, borrower, req } = await overdueFixture();
    const first = await act(borrower.token, req._id, 'return');
    expect(first.status).toBe(200);
    expect(first.body.data.request.status).toBe('overdue'); // not downgraded
    expect(first.body.data.request.returnConfirmedByBorrower).toBe(true);

    const second = await act(lender.token, req._id, 'return');
    expect(second.status).toBe(200);
    expect(second.body.data.request.status).toBe('completed');
    expect(await rangesFor(req.item, req._id)).toHaveLength(0);
    expect(await Notification.countDocuments({ type: 'overdue', relatedRequest: req._id })).toBe(1);
  });

  it('does not touch requests whose dates have not passed', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    await approveAndReach(lender, borrower, req._id, 'borrowed');
    const res = await getDetail(borrower.token, req._id);
    expect(res.body.data.request.status).toBe('borrowed');
    expect(await Notification.countDocuments({ type: 'overdue', relatedRequest: req._id })).toBe(0);
  });
});

// Both transaction modes are exercised: replica-set transactions (default)
// and the forced standalone compensation path (BORROW_FORCE_NO_TXN=1).
describe.each([
  ['replica-set transactions', false],
  ['standalone compensation path', true],
])('concurrency: %s', (_label, forceNoTxn) => {
  beforeAll(() => {
    if (forceNoTxn) process.env.BORROW_FORCE_NO_TXN = '1';
  });

  afterAll(() => {
    delete process.env.BORROW_FORCE_NO_TXN;
  });

  it('two overlapping approvals race: exactly one 200, one 409, one range', async () => {
    const { lender, communityId, item } = await fixture();
    const b1 = await addBorrower(communityId, 'race1');
    const b2 = await addBorrower(communityId, 'race2');
    const r1 = await createRequest(b1, item._id, dayOffset(2), dayOffset(4));
    const r2 = await createRequest(b2, item._id, dayOffset(3), dayOffset(5)); // overlaps r1

    const [a, b] = await Promise.allSettled([
      act(lender.token, r1._id, 'approve'),
      act(lender.token, r2._id, 'approve'),
    ]);
    const statuses = [a.value.status, b.value.status].sort();
    expect(statuses).toEqual([200, 409]);

    const fresh1 = await BorrowRequest.findById(r1._id);
    const fresh2 = await BorrowRequest.findById(r2._id);
    const itemDoc = await Item.findById(item._id);
    const ranges = itemDoc.reservedRanges ?? [];

    // Exactly one approval survived, and it is the one holding the range.
    const approved = [fresh1, fresh2].filter((r) => r.status === 'approved');
    const pending = [fresh1, fresh2].filter((r) => r.status === 'pending');
    expect(approved).toHaveLength(1);
    expect(pending).toHaveLength(1);
    expect(ranges).toHaveLength(1);
    expect(String(ranges[0].request)).toBe(String(approved[0]._id));
  });

  it('two non-overlapping approvals both succeed with two ranges', async () => {
    const { lender, communityId, item } = await fixture();
    const b1 = await addBorrower(communityId, 'adj1');
    const b2 = await addBorrower(communityId, 'adj2');
    const r1 = await createRequest(b1, item._id, dayOffset(2), dayOffset(4));
    const r2 = await createRequest(b2, item._id, dayOffset(6), dayOffset(8));

    const [a, b] = await Promise.allSettled([
      act(lender.token, r1._id, 'approve'),
      act(lender.token, r2._id, 'approve'),
    ]);
    expect([a.value.status, b.value.status]).toEqual([200, 200]);
    expect((await BorrowRequest.findById(r1._id)).status).toBe('approved');
    expect((await BorrowRequest.findById(r2._id)).status).toBe('approved');
    expect((await Item.findById(item._id)).reservedRanges).toHaveLength(2);
  });

  it('approve vs cancel: never approved-without-range, never cancelled-with-range', async () => {
    const { lender, borrower, item } = await fixture();
    for (let i = 0; i < 3; i += 1) {
      const req = await createRequest(borrower, item._id, dayOffset(2 + i * 2), dayOffset(3 + i * 2));
      const [a, c] = await Promise.allSettled([
        act(lender.token, req._id, 'approve'),
        act(borrower.token, req._id, 'cancel'),
      ]);
      // Valid outcomes: cancel lands first (approve -> 409) or approve lands
      // first and the borrower then cancels the approved request (both 200).
      // What must never happen is both failing.
      const statuses = [a.value.status, c.value.status];
      for (const status of statuses) expect([200, 409]).toContain(status);
      expect(statuses).toContain(200);

      const fresh = await BorrowRequest.findById(req._id);
      const ranges = await rangesFor(item._id, req._id);
      if (fresh.status === 'approved') {
        expect(ranges).toHaveLength(1); // approved implies reservation held
      } else {
        expect(fresh.status).toBe('cancelled');
        expect(ranges).toHaveLength(0); // cancelled implies no reservation
      }
    }
  });

  it('approve vs reject: final state owns the range invariant', async () => {
    const { lender, borrower, communityId, item } = await fixture();
    for (let i = 0; i < 3; i += 1) {
      const b = i === 0 ? borrower : await addBorrower(communityId, `rr${i}`);
      const req = await createRequest(b, item._id, dayOffset(2 + i * 2), dayOffset(3 + i * 2));
      const [a, r] = await Promise.allSettled([
        act(lender.token, req._id, 'approve'),
        act(lender.token, req._id, 'reject'),
      ]);
      expect([a.value.status, r.value.status].sort()).toEqual([200, 409]);

      const fresh = await BorrowRequest.findById(req._id);
      const ranges = await rangesFor(item._id, req._id);
      if (fresh.status === 'approved') {
        expect(ranges).toHaveLength(1);
      } else {
        expect(fresh.status).toBe('rejected');
        expect(ranges).toHaveLength(0);
      }
    }
  });

  it('a loser of the approval race leaves zero side effects behind', async () => {
    const { lender, communityId, item } = await fixture();
    const b1 = await addBorrower(communityId, 'loss1');
    const b2 = await addBorrower(communityId, 'loss2');
    const winner = await createRequest(b1, item._id, dayOffset(2), dayOffset(4));
    const loser = await createRequest(b2, item._id, dayOffset(3), dayOffset(5));
    expect((await act(lender.token, winner._id, 'approve')).status).toBe(200);

    const res = await act(lender.token, loser._id, 'approve');
    expect(res.status).toBe(409);
    expect((await BorrowRequest.findById(loser._id)).status).toBe('pending');
    expect(await rangesFor(item._id, loser._id)).toHaveLength(0);
    expect(await Notification.countDocuments({ type: 'borrow_approved', relatedRequest: loser._id })).toBe(0);
    expect(await Notification.countDocuments({ type: 'borrow_rejected', relatedRequest: loser._id })).toBe(0);
    expect(await rangesFor(item._id, winner._id)).toHaveLength(1);
  });
});

describe('state machine authority', () => {
  it('exposes no endpoint that accepts a status value', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    // PATCH action routes ignore any status sent in the body.
    const res = await request(app)
      .patch(`/api/v1/borrow-requests/${req._id}/approve`)
      .set('Authorization', `Bearer ${lender.token}`)
      .send({ status: 'completed', agreedAmount: 1 });
    expect(res.status).toBe(200);
    expect(res.body.data.request.status).toBe('approved');
    expect(res.body.data.request.agreedAmount).toBe(0);
  });

  it('enforces the full actor matrix: wrong role 403, wrong state 409', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));

    // Wrong role (participants, wrong actor).
    expect((await act(borrower.token, req._id, 'approve')).status).toBe(403);
    expect((await act(borrower.token, req._id, 'reject')).status).toBe(403);
    expect((await act(lender.token, req._id, 'cancel')).status).toBe(403);

    // Wrong state.
    expect((await act(lender.token, req._id, 'handover')).status).toBe(409);
    expect((await act(lender.token, req._id, 'return')).status).toBe(409);
    expect((await act(lender.token, req._id, 'dispute')).status).toBe(409);
  });

  it('keeps the confirmation flags and status consistent end to end', async () => {
    const { lender, borrower, item } = await fixture();
    const req = await createRequest(borrower, item._id, dayOffset(2), dayOffset(4));
    await act(lender.token, req._id, 'approve');
    await act(borrower.token, req._id, 'handover');
    await act(lender.token, req._id, 'handover');
    await act(borrower.token, req._id, 'return');
    await act(lender.token, req._id, 'return');

    const final = await getDetail(borrower.token, req._id);
    const r = final.body.data.request;
    expect(r.status).toBe('completed');
    expect(r.handoverConfirmedByBorrower && r.handoverConfirmedByLender).toBe(true);
    expect(r.returnConfirmedByBorrower && r.returnConfirmedByLender).toBe(true);
    expect(await rangesFor(item._id, req._id)).toHaveLength(0);
  });
});
