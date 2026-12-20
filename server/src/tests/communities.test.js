import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { initTestApp } from './testApp.js';
import Membership from '../models/Membership.js';
import Community from '../models/Community.js';

let app;
let cleanup;
let userOne;
let userTwo;

const PASSWORD = 'supersecret1';

async function registerUser(prefix) {
  const email = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
  const res = await request(app).post('/api/v1/auth/register').send({ name: `${prefix} user`, email, password: PASSWORD });
  expect(res.status).toBe(201);
  return { email, token: res.body.data.accessToken, id: res.body.data.user._id };
}

function auth(token) {
  return { Authorization: `Bearer ${token}` };
}

async function createCommunity(token, overrides = {}) {
  const res = await request(app)
    .post('/api/v1/communities')
    .set(auth(token))
    .send({
      name: `Community ${Math.random().toString(36).slice(2, 8)}`,
      type: 'campus',
      city: 'Pune',
      area: 'Kothrud',
      ...overrides,
    });
  return res;
}

beforeAll(async () => {
  ({ app, cleanup } = await initTestApp());
  userOne = await registerUser('owner');
  userTwo = await registerUser('joiner');
});

afterAll(async () => {
  await cleanup();
});

describe('community permissions are enforced server-side', () => {
  it('rejects unauthenticated access to every community endpoint', async () => {
    const community = await createCommunity(userOne.token);

    const checks = [
      request(app).get('/api/v1/communities'),
      request(app).post('/api/v1/communities').send({ name: 'X', type: 'campus', city: 'Y', area: 'Z' }),
      request(app).get(`/api/v1/communities/${community.body.data.community._id}`),
      request(app).post(`/api/v1/communities/${community.body.data.community._id}/join`),
      request(app).delete(`/api/v1/communities/${community.body.data.community._id}/leave`),
      request(app).get(`/api/v1/communities/${community.body.data.community._id}/members`),
    ];

    for (const check of checks) {
      const res = await check;
      expect(res.status).toBe(401);
    }
  });

  it('hides the member list from non-members with 403', async () => {
    const community = await createCommunity(userOne.token);
    const id = community.body.data.community._id;

    const asOwner = await request(app).get(`/api/v1/communities/${id}/members`).set(auth(userOne.token));
    expect(asOwner.status).toBe(200);
    expect(asOwner.body.data.items.length).toBe(1);

    const asStranger = await request(app).get(`/api/v1/communities/${id}/members`).set(auth(userTwo.token));
    expect(asStranger.status).toBe(403);
    expect(asStranger.body.success).toBe(false);
  });
});

describe('POST /api/v1/communities', () => {
  it('creates a community and makes the creator an active member', async () => {
    const res = await createCommunity(userOne.token, { name: 'Physics Study Group', description: 'Borrow lab gear' });

    expect(res.status).toBe(201);
    expect(res.body.data.community.myStatus).toBe('active');
    expect(res.body.data.community.memberCount).toBe(1);
    expect(res.body.data.community.createdBy).toBe(userOne.id);

    const membership = await Membership.findOne({ user: userOne.id, community: res.body.data.community._id });
    expect(membership.status).toBe('active');
  });

  it('rejects invalid payloads with 400 and an errors array', async () => {
    const badType = await request(app)
      .post('/api/v1/communities')
      .set(auth(userOne.token))
      .send({ name: 'Valid Name', type: 'country', city: 'Pune', area: 'Kothrud' });
    expect(badType.status).toBe(400);
    expect(badType.body.message).toBe('Validation failed');

    const missingArea = await request(app)
      .post('/api/v1/communities')
      .set(auth(userOne.token))
      .send({ name: 'Valid Name', type: 'campus', city: 'Pune' });
    expect(missingArea.status).toBe(400);
    expect(Array.isArray(missingArea.body.errors)).toBe(true);
  });
});

describe('GET /api/v1/communities', () => {
  let cameraCommunity;
  let tripodCommunity;

  beforeAll(async () => {
    cameraCommunity = await createCommunity(userOne.token, { name: 'Camera Club Pune' });
    tripodCommunity = await createCommunity(userOne.token, { name: 'Tripod Society', type: 'neighbourhood', city: 'Mumbai' });
  });

  it('returns items with memberCount and myStatus', async () => {
    const res = await request(app).get('/api/v1/communities').set(auth(userTwo.token));
    expect(res.status).toBe(200);
    expect(res.body.data.items.length).toBeGreaterThan(0);
    const item = res.body.data.items[0];
    expect(item).toHaveProperty('memberCount');
    expect(item).toHaveProperty('myStatus');
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');
  });

  it('filters by search and type together', async () => {
    const search = await request(app).get('/api/v1/communities?search=Camera').set(auth(userTwo.token));
    expect(search.status).toBe(200);
    expect(search.body.data.items.map((i) => i.name)).toContain('Camera Club Pune');
    expect(search.body.data.items.every((i) => /camera/i.test(i.name) || /camera/i.test(i.description || ''))).toBe(true);

    const typed = await request(app).get('/api/v1/communities?type=neighbourhood').set(auth(userTwo.token));
    expect(typed.status).toBe(200);
    expect(typed.body.data.items.every((i) => i.type === 'neighbourhood')).toBe(true);

    const combined = await request(app)
      .get('/api/v1/communities?search=Tripod&type=neighbourhood&city=Mumbai')
      .set(auth(userTwo.token));
    expect(combined.status).toBe(200);
    expect(combined.body.data.items.map((i) => i.name)).toContain('Tripod Society');
  });

  it('paginates and rejects out-of-range limits', async () => {
    const page = await request(app).get('/api/v1/communities?page=1&limit=1').set(auth(userTwo.token));
    expect(page.status).toBe(200);
    expect(page.body.data.items.length).toBe(1);
    expect(page.body.data.limit).toBe(1);
    expect(page.body.data.total).toBeGreaterThanOrEqual(2);

    const tooBig = await request(app).get('/api/v1/communities?limit=999').set(auth(userTwo.token));
    expect(tooBig.status).toBe(400);

    const zeroPage = await request(app).get('/api/v1/communities?page=0').set(auth(userTwo.token));
    expect(zeroPage.status).toBe(400);

    const pastEnd = await request(app).get('/api/v1/communities?page=999').set(auth(userTwo.token));
    expect(pastEnd.status).toBe(200);
    expect(pastEnd.body.data.items).toEqual([]);
  });

  it('returns 404 for a missing community and 400 for a malformed id', async () => {
    const missing = await request(app)
      .get('/api/v1/communities/64b000000000000000000000')
      .set(auth(userTwo.token));
    expect(missing.status).toBe(404);

    const malformed = await request(app).get('/api/v1/communities/not-an-id').set(auth(userTwo.token));
    expect(malformed.status).toBe(400);
    expect(malformed.body.message).toBe('Validation failed');
  });
});

describe('membership lifecycle', () => {
  it('lets a user join multiple communities but never twice', async () => {
    const first = await createCommunity(userOne.token, { name: 'Join One' });
    const second = await createCommunity(userOne.token, { name: 'Join Two' });

    const joinFirst = await request(app)
      .post(`/api/v1/communities/${first.body.data.community._id}/join`)
      .set(auth(userTwo.token));
    expect(joinFirst.status).toBe(201);

    const duplicate = await request(app)
      .post(`/api/v1/communities/${first.body.data.community._id}/join`)
      .set(auth(userTwo.token));
    expect(duplicate.status).toBe(409);

    const joinSecond = await request(app)
      .post(`/api/v1/communities/${second.body.data.community._id}/join`)
      .set(auth(userTwo.token));
    expect(joinSecond.status).toBe(201);

    const memberships = await Membership.countDocuments({ user: userTwo.id, status: 'active' });
    expect(memberships).toBe(2);
  });

  it('resolves concurrent duplicate joins to exactly one success and one 409', async () => {
    const community = await createCommunity(userOne.token, { name: 'Race Join' });
    const id = community.body.data.community._id;

    const [a, b] = await Promise.all([
      request(app).post(`/api/v1/communities/${id}/join`).set(auth(userTwo.token)),
      request(app).post(`/api/v1/communities/${id}/join`).set(auth(userTwo.token)),
    ]);

    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([201, 409]);
    expect(await Membership.countDocuments({ user: userTwo.id, community: id })).toBe(1);
  });

  it('rejects a blocked user with 403', async () => {
    const community = await createCommunity(userOne.token, { name: 'Blocked Community' });
    const id = community.body.data.community._id;
    await Membership.create({ user: userTwo.id, community: id, status: 'blocked' });

    const res = await request(app).post(`/api/v1/communities/${id}/join`).set(auth(userTwo.token));
    expect(res.status).toBe(403);
    expect(res.body.message).toBe('You are blocked from this community');
  });

  it('returns 404 when joining a missing or inactive community', async () => {
    const missing = await request(app)
      .post('/api/v1/communities/64b000000000000000000000/join')
      .set(auth(userTwo.token));
    expect(missing.status).toBe(404);

    const community = await createCommunity(userOne.token, { name: 'Soon Inactive' });
    await Community.updateOne({ _id: community.body.data.community._id }, { isActive: false });
    const inactive = await request(app)
      .post(`/api/v1/communities/${community.body.data.community._id}/join`)
      .set(auth(userTwo.token));
    expect(inactive.status).toBe(404);
  });

  it('shows myStatus as active after joining and none after leaving', async () => {
    const community = await createCommunity(userOne.token, { name: 'Status Flip' });
    const id = community.body.data.community._id;

    await request(app).post(`/api/v1/communities/${id}/join`).set(auth(userTwo.token));
    const joined = await request(app).get(`/api/v1/communities/${id}`).set(auth(userTwo.token));
    expect(joined.body.data.community.myStatus).toBe('active');
    expect(joined.body.data.community.memberCount).toBe(2);

    const leave = await request(app).delete(`/api/v1/communities/${id}/leave`).set(auth(userTwo.token));
    expect(leave.status).toBe(200);

    const afterLeave = await request(app).get(`/api/v1/communities/${id}`).set(auth(userTwo.token));
    expect(afterLeave.body.data.community.myStatus).toBe('none');
    expect(afterLeave.body.data.community.memberCount).toBe(1);

    const leaveAgain = await request(app).delete(`/api/v1/communities/${id}/leave`).set(auth(userTwo.token));
    expect(leaveAgain.status).toBe(409);
  });
});

describe('GET /api/v1/communities/:id/members', () => {
  it('returns member names only, never emails or password hashes', async () => {
    const community = await createCommunity(userOne.token, { name: 'Member Privacy' });
    const id = community.body.data.community._id;
    await request(app).post(`/api/v1/communities/${id}/join`).set(auth(userTwo.token));

    const res = await request(app).get(`/api/v1/communities/${id}/members`).set(auth(userOne.token));
    expect(res.status).toBe(200);
    expect(res.body.data.items.length).toBe(2);

    const raw = JSON.stringify(res.body);
    expect(raw).not.toContain('passwordHash');
    expect(raw).not.toContain(userOne.email);
    expect(raw).not.toContain(userTwo.email);
    for (const item of res.body.data.items) {
      expect(item.user).toHaveProperty('name');
      expect(item.user).not.toHaveProperty('email');
      expect(item.user).not.toHaveProperty('passwordHash');
      expect(['active', 'pending', 'blocked']).toContain(item.status);
    }
  });
});
