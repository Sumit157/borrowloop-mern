import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { initTestApp } from './testApp.js';
import User from '../models/User.js';
import Community from '../models/Community.js';
import Item from '../models/Item.js';
import BorrowRequest from '../models/BorrowRequest.js';
import Review from '../models/Review.js';
import Report from '../models/Report.js';
import AdminAudit from '../models/AdminAudit.js';
import { DASHBOARD_STATUSES } from '../controllers/dashboard.controller.js';

let app, cleanup;
const password = 'supersecret1';
const email = (s) => `${s}-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
async function user(prefix) {
  const response = await request(app).post('/api/v1/auth/register').send({ name: prefix, email: email(prefix), password });
  expect(response.status).toBe(201);
  return { id: response.body.data.user._id, token: response.body.data.accessToken };
}
async function item(owner, community) {
  return Item.create({
    title: 'A test item', category: 'tools', owner, community, condition: 'good',
    city: 'Pune', area: 'Kothrud', pricing: { type: 'free', amount: 0 },
    availability: { startDate: new Date(), endDate: new Date(Date.now() + 86400000) },
  });
}
function requestDoc(itemId, borrower, lender, status) {
  return BorrowRequest.create({
    item: itemId, borrower, lender, status, agreedAmount: 0,
    requestedStartDate: new Date(), requestedEndDate: new Date(Date.now() + 86400000),
  });
}

beforeAll(async () => { ({ app, cleanup } = await initTestApp()); });
afterAll(async () => { if (cleanup) await cleanup(); });

describe('Phase 6 dashboard, reviews, reports and admin', () => {
  it('calculates server-side dashboard counts from only the signed-in user records', async () => {
    const a = await user('dash-a'), b = await user('dash-b'), c = await user('dash-c');
    const community = await Community.create({ name: 'Test', type: 'campus', city: 'Pune', area: 'Kothrud', createdBy: a.id });
    const owned = await item(a.id, community._id);
    await item(b.id, community._id);
    for (const status of DASHBOARD_STATUSES.activeBorrowing) await requestDoc(owned._id, a.id, b.id, status);
    await requestDoc(owned._id, b.id, a.id, 'pending');
    await requestDoc(owned._id, c.id, b.id, 'borrowed');

    const response = await request(app).get('/api/v1/dashboard/summary').set('Authorization', `Bearer ${a.token}`);
    expect(response.status).toBe(200);
    expect(response.body.data.stats).toMatchObject({
      activeListings: 1, pendingReceived: 1, activeBorrowing: 4, completedTransactions: 0,
      awaitingConfirmation: 2,
    });
    expect(DASHBOARD_STATUSES.activeBorrowing).toEqual(['borrowed', 'return_requested', 'overdue', 'disputed']);
  });

  it('allows only completed participants to review and rejects duplicate/self/outsider reviews', async () => {
    const lender = await user('review-lender'), borrower = await user('review-borrower'), outsider = await user('review-outsider');
    const community = await Community.create({ name: 'Review', type: 'campus', city: 'Pune', area: 'Kothrud', createdBy: lender.id });
    const listing = await item(lender.id, community._id);
    const pending = await requestDoc(listing._id, borrower.id, lender.id, 'pending');
    const complete = await requestDoc(listing._id, borrower.id, lender.id, 'completed');

    const post = (token, body) => request(app).post('/api/v1/reviews').set('Authorization', `Bearer ${token}`).send(body);
    expect((await post(borrower.token, { borrowRequest: pending._id, rating: 5, comment: 'Good' })).status).toBe(404);
    expect((await post(outsider.token, { borrowRequest: complete._id, rating: 5, comment: 'Good' })).status).toBe(403);
    expect((await post(borrower.token, { borrowRequest: complete._id, rating: 5, comment: '  ' })).status).toBe(400);
    const concurrent = await Promise.all([
      post(borrower.token, { borrowRequest: complete._id, rating: 5, comment: 'Good' }),
      post(borrower.token, { borrowRequest: complete._id, rating: 4, comment: 'Again' }),
    ]);
    expect(concurrent.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await post(lender.token, { borrowRequest: complete._id, rating: 4, comment: 'Other participant review' })).status).toBe(201);
    const reviews = await request(app).get(`/api/v1/users/${lender.id}/reviews`).set('Authorization', `Bearer ${outsider.token}`);
    expect(reviews.body.data.count).toBe(1);
    expect(reviews.body.data.average).toBeGreaterThanOrEqual(4);
    expect(await Review.countDocuments({ borrowRequest: complete._id })).toBe(2);
    const publicProfile = await request(app).get(`/api/v1/users/${lender.id}`).set('Authorization', `Bearer ${outsider.token}`);
    expect(publicProfile.body.data.user).toMatchObject({ _id: lender.id, name: 'review-lender' });
    expect(publicProfile.body.data.user).not.toHaveProperty('email');
    expect(publicProfile.body.data.user).not.toHaveProperty('role');
  });

  it('scopes reports to the reporter, rejects self and duplicate pending reports, gates admin and audits moderation', async () => {
    const reporter = await user('reporter'), admin = await user('admin'), stranger = await user('stranger');
    await User.updateOne({ _id: admin.id }, { role: 'admin' });
    const community = await Community.create({ name: 'Reports', type: 'campus', city: 'Pune', area: 'Kothrud', createdBy: reporter.id });
    const listing = await item(reporter.id, community._id);
    const submit = (token, body) => request(app).post('/api/v1/reports').set('Authorization', `Bearer ${token}`).send(body);
    expect((await submit(reporter.token, { targetType: 'user', targetId: reporter.id, reason: 'Bad user' })).status).toBe(400);
    const badTarget = await submit(reporter.token, { targetType: 'user', targetId: 'aaaaaaaaaaaaaaaaaaaaaaaa', reason: 'Missing user' });
    expect(badTarget.status).toBe(404);
    const competing = await Promise.all([
      submit(reporter.token, { targetType: 'item', targetId: listing._id, reason: 'Unsafe item' }),
      submit(reporter.token, { targetType: 'item', targetId: listing._id, reason: 'Again report' }),
    ]);
    expect(competing.map((r) => r.status).sort()).toEqual([201, 409]);
    const created = competing.find((r) => r.status === 201);
    const mine = await request(app).get('/api/v1/reports/mine').set('Authorization', `Bearer ${reporter.token}`);
    expect(mine.body.data.reports).toHaveLength(1);
    expect((await request(app).get('/api/v1/admin/reports').set('Authorization', `Bearer ${stranger.token}`)).status).toBe(403);
    const updated = await request(app).patch(`/api/v1/admin/reports/${created.body.data.report._id}`)
      .set('Authorization', `Bearer ${admin.token}`).send({ status: 'resolved', note: 'Confirmed' });
    expect(updated.status).toBe(200);
    expect(await AdminAudit.countDocuments({ targetId: created.body.data.report._id, newStatus: 'resolved' })).toBe(1);
    expect((await request(app).get('/api/v1/reports/mine').set('Authorization', `Bearer ${stranger.token}`)).body.data.reports).toHaveLength(0);
    expect(await Report.countDocuments()).toBe(1);
    expect((await request(app).patch(`/api/v1/admin/items/${listing._id}/archive`)
      .set('Authorization', `Bearer ${reporter.token}`).send({})).status).toBe(403);
  });

  it('archives an item and persists its audit record before returning success', async () => {
    const owner = await user('archive-owner'), admin = await user('archive-admin');
    await User.updateOne({ _id: admin.id }, { role: 'admin' });
    const community = await Community.create({ name: 'Archive', type: 'campus', city: 'Pune', area: 'Kothrud', createdBy: owner.id });
    const listing = await item(owner.id, community._id);
    const response = await request(app).patch(`/api/v1/admin/items/${listing._id}/archive`)
      .set('Authorization', `Bearer ${admin.token}`).send({ note: 'Inappropriate listing' });
    expect(response.status).toBe(200);
    expect(await Item.findById(listing._id).select('status')).toMatchObject({ status: 'archived' });
    expect(await AdminAudit.countDocuments({ targetId: listing._id, action: 'item_archived' })).toBe(1);
  });
});
