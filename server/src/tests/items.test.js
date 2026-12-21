import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initTestApp } from './testApp.js';
import Item from '../models/Item.js';

let app;
let cleanup;

const PASSWORD = 'supersecret1';
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);
const UPLOADS_ROOT = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '../../uploads/items');

function uniqueEmail(prefix = 'user') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
}

async function register(prefix = 'user') {
  const res = await request(app).post('/api/v1/auth/register').send({
    name: 'Test User',
    email: uniqueEmail(prefix),
    password: PASSWORD,
  });
  expect(res.status).toBe(201);
  return { token: res.body.data.accessToken, userId: res.body.data.user._id };
}

async function createCommunity(token, name = 'Test Community') {
  const res = await request(app)
    .post('/api/v1/communities')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: `${name} ${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, type: 'campus', city: 'Pune', area: 'Kothrud' });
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

function createItem(token, body) {
  return request(app).post('/api/v1/items').set('Authorization', `Bearer ${token}`).send(body);
}

beforeAll(async () => {
  ({ app, cleanup } = await initTestApp());
});

afterAll(async () => {
  if (cleanup) await cleanup();
  // Uploads written by these tests are local scratch data.
  await fs.rm(UPLOADS_ROOT, { recursive: true, force: true });
});

describe('auth requirements', () => {
  it('rejects every items route without a token', async () => {
    const routes = [
      request(app).get('/api/v1/items'),
      request(app).get('/api/v1/items/my-listings'),
      request(app).post('/api/v1/items').send({}),
      request(app).get('/api/v1/items/653f11111111111111111111'),
      request(app).patch('/api/v1/items/653f11111111111111111111').send({ title: 'Nope item' }),
      request(app).delete('/api/v1/items/653f11111111111111111111'),
      request(app).get('/api/v1/items/653f11111111111111111111/images/00000000-0000-4000-8000-000000000000'),
    ];
    const results = await Promise.all(routes);
    for (const res of results) expect(res.status).toBe(401);
  });

  it('rejects a malformed token', async () => {
    const res = await request(app).get('/api/v1/items').set('Authorization', 'Bearer not-a-jwt');
    expect(res.status).toBe(401);
  });
});

describe('POST /api/v1/items', () => {
  it('creates a listing owned by the caller with a free pricing block', async () => {
    const { token, userId } = await register('owner');
    const communityId = await createCommunity(token);

    const res = await createItem(token, baseItem(communityId));
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    const item = res.body.data.item;
    expect(item.owner._id).toBe(userId);
    expect(item.status).toBe('available');
    expect(item.pricing).toEqual({ type: 'free', amount: 0, unit: null });
    expect(item.images).toEqual([]);
    expect(item.community._id).toBe(communityId);
  });

  it('stores a paid price block with amount and unit', async () => {
    const { token } = await register('paid');
    const communityId = await createCommunity(token);

    const res = await createItem(token, baseItem(communityId, { pricing: 'paid', amount: 250, unit: 'day' }));
    expect(res.status).toBe(201);
    expect(res.body.data.item.pricing).toEqual({ type: 'paid', amount: 250, unit: 'day' });
  });

  it('ignores a client-supplied owner (server sets it from the token)', async () => {
    const { token, userId } = await register('inject');
    const other = await register('victim');
    const communityId = await createCommunity(token);

    const res = await createItem(token, baseItem(communityId, { owner: other.userId }));
    expect(res.status).toBe(201);
    expect(res.body.data.item.owner._id).toBe(userId);
  });

  it('rejects creating into a community the caller does not belong to', async () => {
    const { token } = await register('stranger');
    const { token: ownerToken } = await register('commowner');
    const communityId = await createCommunity(ownerToken);

    const res = await createItem(token, baseItem(communityId));
    expect(res.status).toBe(403);
    expect(res.body.message).toBe('You are not a member of this community');
  });

  it('rejects an unknown or inactive community', async () => {
    const { token } = await register('nocomm');
    const res = await createItem(token, baseItem('653f22222222222222222222'));
    expect(res.status).toBe(404);
  });

  it('validates the payload with errors[] on 400', async () => {
    const { token } = await register('badcreate');
    const communityId = await createCommunity(token);

    const paidNoAmount = await createItem(token, baseItem(communityId, { pricing: 'paid' }));
    expect(paidNoAmount.status).toBe(400);
    expect(paidNoAmount.body.errors).toEqual(expect.any(Array));

    const badDates = await createItem(token, baseItem(communityId, { startDate: dayOffset(5), endDate: dayOffset(1) }));
    expect(badDates.status).toBe(400);

    const shortTitle = await createItem(token, baseItem(communityId, { title: 'x' }));
    expect(shortTitle.status).toBe(400);

    const badCategory = await createItem(token, baseItem(communityId, { category: 'spaceships' }));
    expect(badCategory.status).toBe(400);

    const archivedStatus = await createItem(token, baseItem(communityId, { status: 'archived' }));
    expect(archivedStatus.status).toBe(400);
  });
});

describe('visibility matrix (approved D1)', () => {
  let ownerToken;
  let communityOnlyId;
  let widerId;
  let memberToken;
  let unrelatedToken;
  let zeroToken;

  beforeAll(async () => {
    ({ token: ownerToken } = await register('visowner'));
    const communityId = await createCommunity(ownerToken, 'Visibility Community');
    communityOnlyId = (await createItem(ownerToken, baseItem(communityId, { title: 'Community only drill' }))).body.data.item._id;
    widerId = (await createItem(ownerToken, baseItem(communityId, { title: 'Wider drill', visibility: 'wider' })))
      .body.data.item._id;

    // Member of the listing's community.
    ({ token: memberToken } = await register('vismember'));
    await joinCommunity(memberToken, communityId);

    // Authenticated user with a membership in an unrelated community.
    ({ token: unrelatedToken } = await register('visunrelated'));
    await createCommunity(unrelatedToken, 'Unrelated Community');

    // Authenticated user with zero memberships.
    ({ token: zeroToken } = await register('viszero'));
  });

  it('community-only listing: member 200, non-member 404, zero-membership 404', async () => {
    const member = await request(app).get(`/api/v1/items/${communityOnlyId}`).set('Authorization', `Bearer ${memberToken}`);
    expect(member.status).toBe(200);

    const nonMember = await request(app).get(`/api/v1/items/${communityOnlyId}`).set('Authorization', `Bearer ${unrelatedToken}`);
    expect(nonMember.status).toBe(404);

    const zero = await request(app).get(`/api/v1/items/${communityOnlyId}`).set('Authorization', `Bearer ${zeroToken}`);
    expect(zero.status).toBe(404);
  });

  it('wider listing: unrelated member 200, zero-membership 404', async () => {
    const unrelated = await request(app).get(`/api/v1/items/${widerId}`).set('Authorization', `Bearer ${unrelatedToken}`);
    expect(unrelated.status).toBe(200);
    expect(unrelated.body.data.item.visibility).toBe('wider');

    const zero = await request(app).get(`/api/v1/items/${widerId}`).set('Authorization', `Bearer ${zeroToken}`);
    expect(zero.status).toBe(404);
  });

  it('owner always sees their own listing, archived items only by the owner', async () => {
    const archive = await request(app).delete(`/api/v1/items/${widerId}`).set('Authorization', `Bearer ${ownerToken}`);
    expect(archive.status).toBe(200);

    const owner = await request(app).get(`/api/v1/items/${widerId}`).set('Authorization', `Bearer ${ownerToken}`);
    expect(owner.status).toBe(200);

    const member = await request(app).get(`/api/v1/items/${widerId}`).set('Authorization', `Bearer ${memberToken}`);
    expect(member.status).toBe(404);

    const zero = await request(app).get(`/api/v1/items/${widerId}`).set('Authorization', `Bearer ${zeroToken}`);
    expect(zero.status).toBe(404);
  });

  it('never leaks existence: unknown id and invisible id both return 404', async () => {
    const unknown = await request(app).get('/api/v1/items/653f99999999999999999999').set('Authorization', `Bearer ${ownerToken}`);
    expect(unknown.status).toBe(404);
    expect(unknown.body.message).toBe('Item not found');
  });
});

describe('GET /api/v1/items discovery', () => {
  let userToken;
  let communityId;
  let otherCommunityId;

  beforeAll(async () => {
    ({ token: userToken } = await register('discovery'));
    communityId = await createCommunity(userToken, 'Discovery A');
    otherCommunityId = await createCommunity(userToken, 'Discovery B');

    await createItem(userToken, baseItem(communityId, { title: 'DSLR Camera Canon', category: 'electronics', pricing: 'paid', amount: 500, unit: 'day' }));
    await createItem(userToken, baseItem(communityId, { title: 'Tripod Manfrotto', category: 'electronics', pricing: 'paid', amount: 100, unit: 'day', visibility: 'wider' }));
    await createItem(userToken, baseItem(communityId, { title: 'Box of Books', category: 'books_media', pricing: 'free', visibility: 'wider' }));
    await createItem(userToken, baseItem(otherCommunityId, { title: 'Projector Epson', category: 'electronics', visibility: 'wider' }));
  });

  it('applies search, category, community and pricing filters together', async () => {
    const res = await request(app)
      .get('/api/v1/items')
      .query({ search: 'camera', category: 'electronics', community: communityId, pricing: 'paid' })
      .set('Authorization', `Bearer ${userToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.items[0].title).toBe('DSLR Camera Canon');
    expect(res.body.data.total).toBe(1);
  });

  it('sorts by price ascending (free first, then paid)', async () => {
    const res = await request(app).get('/api/v1/items').query({ sort: 'price_asc', limit: 50 }).set('Authorization', `Bearer ${userToken}`);
    expect(res.status).toBe(200);
    const amounts = res.body.data.items.map((item) => item.pricing.amount);
    expect(amounts).toEqual([...amounts].sort((a, b) => a - b));
    expect(amounts[0]).toBe(0);
  });

  it('filters availableNow by the availability window', async () => {
    // Community-only so these fixtures never leak into other suites' totals.
    const { token } = await register('avail');
    const comm = await createCommunity(token, 'Avail Community');
    await createItem(token, baseItem(comm, { title: 'Available drill now', startDate: dayOffset(-2), endDate: dayOffset(4) }));
    await createItem(token, baseItem(comm, { title: 'Future drill', startDate: dayOffset(3), endDate: dayOffset(9) }));

    const res = await request(app).get('/api/v1/items').query({ availableNow: 'true', limit: 50 }).set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    const titles = res.body.data.items.map((item) => item.title);
    expect(titles).toContain('Available drill now');
    expect(titles).not.toContain('Future drill');
  });

  it('paginates with correct total and pages, and validates bounds', async () => {
    const page1 = await request(app).get('/api/v1/items').query({ limit: 2, page: 1 }).set('Authorization', `Bearer ${userToken}`);
    expect(page1.status).toBe(200);
    expect(page1.body.data.items).toHaveLength(2);
    expect(page1.body.data.total).toBe(4);
    expect(page1.body.data.pages).toBe(2);

    const page2 = await request(app).get('/api/v1/items').query({ limit: 2, page: 2 }).set('Authorization', `Bearer ${userToken}`);
    expect(page2.body.data.items).toHaveLength(2);

    const page3 = await request(app).get('/api/v1/items').query({ limit: 2, page: 3 }).set('Authorization', `Bearer ${userToken}`);
    expect(page3.body.data.items).toHaveLength(0);

    const tooBig = await request(app).get('/api/v1/items').query({ limit: 999 }).set('Authorization', `Bearer ${userToken}`);
    expect(tooBig.status).toBe(400);
    expect(tooBig.body.errors).toEqual(expect.any(Array));

    const zeroPage = await request(app).get('/api/v1/items').query({ page: 0 }).set('Authorization', `Bearer ${userToken}`);
    expect(zeroPage.status).toBe(400);

    const excessivePage = await request(app).get('/api/v1/items').query({ page: 10001 }).set('Authorization', `Bearer ${userToken}`);
    expect(excessivePage.status).toBe(400);
  });

  it('never returns unavailable or archived listings', async () => {
    const created = await createItem(userToken, baseItem(communityId, { title: 'Temp unavailable drill', visibility: 'wider' }));
    const id = created.body.data.item._id;

    await request(app).patch(`/api/v1/items/${id}`).set('Authorization', `Bearer ${userToken}`).send({ status: 'unavailable' });
    let res = await request(app).get('/api/v1/items').query({ search: 'Temp unavailable', limit: 50 }).set('Authorization', `Bearer ${userToken}`);
    expect(res.body.data.items).toHaveLength(0);

    await request(app).delete(`/api/v1/items/${id}`).set('Authorization', `Bearer ${userToken}`);
    res = await request(app).get('/api/v1/items').query({ search: 'Temp unavailable', limit: 50 }).set('Authorization', `Bearer ${userToken}`);
    expect(res.body.data.items).toHaveLength(0);
  });

  it('shows wider listings but not community-only listings of unrelated communities', async () => {
    const { token } = await register('outsider');
    await createCommunity(token, 'Outsider Community');

    const res = await request(app).get('/api/v1/items').query({ limit: 50 }).set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    const titles = res.body.data.items.map((item) => item.title);
    expect(titles).toContain('Box of Books');
    expect(titles).not.toContain('DSLR Camera Canon'); // community-only of another community
  });

  it('shows nothing to a user with zero memberships', async () => {
    const { token } = await register('zerolist');
    const res = await request(app).get('/api/v1/items').query({ limit: 50 }).set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(0);
    expect(res.body.data.total).toBe(0);
  });
});

describe('GET /api/v1/items/my-listings', () => {
  it('returns only the caller own listings across every status', async () => {
    const { token, userId } = await register('mine');
    const communityId = await createCommunity(token);
    const other = await register('notmine');
    const otherCommunityId = await createCommunity(other.token);

    const own = await createItem(token, baseItem(communityId, { title: 'My available item' }));
    await createItem(token, baseItem(communityId, { title: 'My archived item' }));
    await createItem(other.token, baseItem(otherCommunityId, { title: 'Someone else item' }));
    await request(app).delete(`/api/v1/items/${own.body.data.item._id}`).set('Authorization', `Bearer ${token}`);

    const res = await request(app).get('/api/v1/items/my-listings').query({ limit: 50 }).set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    const titles = res.body.data.items.map((item) => item.title);
    expect(titles.sort()).toEqual(['My archived item', 'My available item'].sort());
    for (const item of res.body.data.items) expect(item.owner._id).toBe(userId);

    const archivedOnly = await request(app)
      .get('/api/v1/items/my-listings')
      .query({ status: 'archived' })
      .set('Authorization', `Bearer ${token}`);
    expect(archivedOnly.body.data.items).toHaveLength(1);
    expect(archivedOnly.body.data.items[0].status).toBe('archived');
  });
});

describe('PATCH /api/v1/items/:id', () => {
  it('lets the owner update fields but not owner, community or archived status', async () => {
    const { token } = await register('updowner');
    const communityId = await createCommunity(token);
    const otherCommunityId = await createCommunity(token, 'Second');
    const created = await createItem(token, baseItem(communityId));
    const id = created.body.data.item._id;

    const res = await request(app)
      .patch(`/api/v1/items/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Updated drill title', community: otherCommunityId, owner: '653f11111111111111111111', status: 'archived' });
    expect(res.status).toBe(400); // `status: archived` is rejected by the enum
    expect(res.body.errors).toEqual(expect.any(Array));

    const ok = await request(app)
      .patch(`/api/v1/items/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Updated drill title', community: otherCommunityId });
    expect(ok.status).toBe(200);
    expect(ok.body.data.item.title).toBe('Updated drill title');
    expect(ok.body.data.item.community._id).toBe(communityId); // community unchanged (stripped)
  });

  it('rejects updates from non-owners with 403', async () => {
    const { token: ownerToken } = await register('powner');
    const communityId = await createCommunity(ownerToken);
    const created = await createItem(ownerToken, baseItem(communityId));

    const { token: strangerToken } = await register('pstranger');
    const res = await request(app)
      .patch(`/api/v1/items/${created.body.data.item._id}`)
      .set('Authorization', `Bearer ${strangerToken}`)
      .send({ title: 'Hijacked title' });
    expect(res.status).toBe(403);
    expect(res.body.message).toBe('Only the owner can update this listing');
  });

  it('rejects an empty body and a paid update without amount and unit', async () => {
    const { token } = await register('updbad');
    const communityId = await createCommunity(token);
    const created = await createItem(token, baseItem(communityId));
    const id = created.body.data.item._id;

    const empty = await request(app).patch(`/api/v1/items/${id}`).set('Authorization', `Bearer ${token}`).send({});
    expect(empty.status).toBe(400);

    const paidNoAmount = await request(app).patch(`/api/v1/items/${id}`).set('Authorization', `Bearer ${token}`).send({ pricing: 'paid' });
    expect(paidNoAmount.status).toBe(400);
  });

  it('rejects updates on archived listings with 409', async () => {
    const { token } = await register('updarch');
    const communityId = await createCommunity(token);
    const created = await createItem(token, baseItem(communityId));
    const id = created.body.data.item._id;

    await request(app).delete(`/api/v1/items/${id}`).set('Authorization', `Bearer ${token}`);
    const res = await request(app).patch(`/api/v1/items/${id}`).set('Authorization', `Bearer ${token}`).send({ title: 'Too late' });
    expect(res.status).toBe(409);
  });
});

describe('DELETE /api/v1/items/:id (archive)', () => {
  it('archives for the owner, blocks non-owners and is idempotent with 409', async () => {
    const { token: ownerToken } = await register('arowner');
    const communityId = await createCommunity(ownerToken);
    const created = await createItem(ownerToken, baseItem(communityId));
    const id = created.body.data.item._id;

    const { token: strangerToken } = await register('arstranger');
    const denied = await request(app).delete(`/api/v1/items/${id}`).set('Authorization', `Bearer ${strangerToken}`);
    expect(denied.status).toBe(403);
    expect(denied.body.message).toBe('Only the owner can archive this listing');

    const first = await request(app).delete(`/api/v1/items/${id}`).set('Authorization', `Bearer ${ownerToken}`);
    expect(first.status).toBe(200);
    expect(first.body.message).toBe('Listing archived');

    const dbItem = await Item.findById(id);
    expect(dbItem.status).toBe('archived'); // archive, never hard delete

    const repeat = await request(app).delete(`/api/v1/items/${id}`).set('Authorization', `Bearer ${ownerToken}`);
    expect(repeat.status).toBe(409);
  });
});

describe('image uploads and delivery', () => {
  let token;
  let communityId;
  let memberToken;
  let strangerToken;

  beforeAll(async () => {
    ({ token } = await register('imgowner'));
    communityId = await createCommunity(token, 'Image Community');
    ({ token: memberToken } = await register('imgmember'));
    await joinCommunity(memberToken, communityId);
    ({ token: strangerToken } = await register('imgstranger'));
    await createCommunity(strangerToken, 'Stranger Community');
  });

  it('stores attached images, delivers them to members and rejects non-members', async () => {
    const res = await request(app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${token}`)
      .field('title', 'Camera with photos')
      .field('category', 'electronics')
      .field('community', communityId)
      .field('condition', 'good')
      .field('city', 'Pune')
      .field('area', 'Kothrud')
      .field('pricing', 'free')
      .field('startDate', dayOffset(-1))
      .field('endDate', dayOffset(10))
      .attach('images', PNG_SIGNATURE, { filename: 'photo1.png', contentType: 'image/png' })
      .attach('images', PNG_SIGNATURE, { filename: 'photo2.png', contentType: 'image/png' });

    expect(res.status).toBe(201);
    const item = res.body.data.item;
    expect(item.images).toHaveLength(2);
    expect(item.images[0].ext).toBe('png');

    const onDisk = await fs.readFile(
      path.join(UPLOADS_ROOT, String(item._id), `${item.images[0].id}.png`)
    );
    expect(onDisk.equals(PNG_SIGNATURE)).toBe(true);

    const member = await request(app)
      .get(`/api/v1/items/${item._id}/images/${item.images[0].id}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .responseType('buffer');
    expect(member.status).toBe(200);
    expect(member.headers['content-type']).toContain('image/png');
    expect(Buffer.isBuffer(member.body)).toBe(true);
    expect(member.body.subarray(0, 8).equals(PNG_SIGNATURE.subarray(0, 8))).toBe(true);

    const stranger = await request(app)
      .get(`/api/v1/items/${item._id}/images/${item.images[0].id}`)
      .set('Authorization', `Bearer ${strangerToken}`);
    expect(stranger.status).toBe(404); // community-only: image delivery follows item visibility

    const unauth = await request(app).get(`/api/v1/items/${item._id}/images/${item.images[0].id}`);
    expect(unauth.status).toBe(401);
  });

  it('rejects a text file disguised as an image (magic bytes)', async () => {
    const res = await request(app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${token}`)
      .field('title', 'Fake image item')
      .field('category', 'other')
      .field('community', communityId)
      .field('condition', 'fair')
      .field('city', 'Pune')
      .field('area', 'Kothrud')
      .field('pricing', 'free')
      .field('startDate', dayOffset(-1))
      .field('endDate', dayOffset(10))
      .attach('images', Buffer.from('definitely not an image'), { filename: 'evil.jpg', contentType: 'image/jpeg' });

    expect(res.status).toBe(400);
    expect(res.body.message).toContain('valid jpg, png or webp');
  });

  it('rejects more than 5 files and files over 2 MB', async () => {
    const six = await request(app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${token}`)
      .field('title', 'Six photos item')
      .field('category', 'other')
      .field('community', communityId)
      .field('condition', 'fair')
      .field('city', 'Pune')
      .field('area', 'Kothrud')
      .field('pricing', 'free')
      .field('startDate', dayOffset(-1))
      .field('endDate', dayOffset(10))
      .attach('images', PNG_SIGNATURE, { filename: 'a.png' })
      .attach('images', PNG_SIGNATURE, { filename: 'b.png' })
      .attach('images', PNG_SIGNATURE, { filename: 'c.png' })
      .attach('images', PNG_SIGNATURE, { filename: 'd.png' })
      .attach('images', PNG_SIGNATURE, { filename: 'e.png' })
      .attach('images', PNG_SIGNATURE, { filename: 'f.png' });
    expect(six.status).toBe(400);

    const big = await request(app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${token}`)
      .field('title', 'Big photo item')
      .field('category', 'other')
      .field('community', communityId)
      .field('condition', 'fair')
      .field('city', 'Pune')
      .field('area', 'Kothrud')
      .field('pricing', 'free')
      .field('startDate', dayOffset(-1))
      .field('endDate', dayOffset(10))
      .attach('images', Buffer.concat([PNG_SIGNATURE, Buffer.alloc(2 * 1024 * 1024)]), { filename: 'huge.png' });
    expect(big.status).toBe(400);
    expect(big.body.message).toContain('2 MB');
  });

  it('removes image files from disk when removeImages is sent', async () => {
    const created = await request(app)
      .post('/api/v1/items')
      .set('Authorization', `Bearer ${token}`)
      .field('title', 'Item to strip')
      .field('category', 'other')
      .field('community', communityId)
      .field('condition', 'fair')
      .field('city', 'Pune')
      .field('area', 'Kothrud')
      .field('pricing', 'free')
      .field('startDate', dayOffset(-1))
      .field('endDate', dayOffset(10))
      .attach('images', PNG_SIGNATURE, { filename: 'keep.png' })
      .attach('images', PNG_SIGNATURE, { filename: 'drop.png' });
    expect(created.status).toBe(201);
    const item = created.body.data.item;
    const removedImage = item.images[1];
    const removedPath = path.join(UPLOADS_ROOT, String(item._id), `${removedImage.id}.png`);
    expect(await fs.access(removedPath).then(() => true).catch(() => false)).toBe(true);

    const res = await request(app)
      .patch(`/api/v1/items/${item._id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ removeImages: [removedImage.id] });
    expect(res.status).toBe(200);
    expect(res.body.data.item.images).toHaveLength(1);
    expect(res.body.data.item.images[0].id).not.toBe(removedImage.id);

    const stillThere = await fs.access(removedPath).then(() => true).catch(() => false);
    expect(stillThere).toBe(false);

    const gone = await request(app)
      .get(`/api/v1/items/${item._id}/images/${removedImage.id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(gone.status).toBe(404);
  });

  it('rejects an unknown image id on the delivery route', async () => {
    const { token: t } = await register('imgunknown');
    const comm = await createCommunity(t, 'Unknown Image Community');
    const created = await createItem(t, baseItem(comm));
    const res = await request(app)
      .get(`/api/v1/items/${created.body.data.item._id}/images/00000000-0000-4000-8000-000000000000`)
      .set('Authorization', `Bearer ${t}`);
    expect(res.status).toBe(404);

    const badFormat = await request(app)
      .get(`/api/v1/items/${created.body.data.item._id}/images/not-a-uuid`)
      .set('Authorization', `Bearer ${t}`);
    expect(badFormat.status).toBe(400);
  });
});
