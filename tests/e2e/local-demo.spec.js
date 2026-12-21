import { expect, test as base } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const test = base.extend({
  api: async ({ playwright }, use) => {
    const { apiURL } = JSON.parse(readFileSync('test-results/e2e-stack.json', 'utf8'));
    const api = await playwright.request.newContext({ baseURL: apiURL });
    await use(api);
    await api.dispose();
  },
});

const password = 'demo-password-123';
let communityId;
let lender;
let borrower;
let itemId;
let requestId;

async function register(request, name, email) {
  const response = await request.post('/api/v1/auth/register', {
    data: { name, email, password },
  });
  expect(response.status()).toBe(201);
  return (await response.json()).data;
}

async function login(page, email) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/dashboard/);
}

test.beforeEach(async ({ api }) => {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const lenderResponse = await register(api, 'Demo Lender', `lender-${suffix}@example.test`);
  const borrowerResponse = await register(api, 'Demo Borrower', `borrower-${suffix}@example.test`);
  lender = lenderResponse;
  borrower = borrowerResponse;

  const communityResponse = await api.post('/api/v1/communities', {
    headers: { Authorization: `Bearer ${lender.accessToken}` },
    data: { name: `Demo Community ${suffix}`, type: 'neighbourhood', city: 'Pune', area: 'Demo' },
  });
  expect(communityResponse.status()).toBe(201);
  communityId = (await communityResponse.json()).data.community._id;
  const joined = await api.post(`/api/v1/communities/${communityId}/join`, {
    headers: { Authorization: `Bearer ${borrower.accessToken}` },
  });
  expect(joined.status()).toBe(201);

  const itemResponse = await api.post('/api/v1/items', {
    headers: { Authorization: `Bearer ${lender.accessToken}` },
    data: {
      title: 'Demo Camera',
      category: 'electronics',
      community: communityId,
      condition: 'good',
      city: 'Pune',
      area: 'Demo',
      pricing: 'free',
      startDate: new Date(Date.now() - 86400000).toISOString(),
      endDate: new Date(Date.now() + 10 * 86400000).toISOString(),
    },
  });
  expect(itemResponse.status()).toBe(201);
  itemId = (await itemResponse.json()).data.item._id;
});

test('two members complete borrowing, review each other, and receive lifecycle notifications', async ({
  browser,
  page,
  api,
}, testInfo) => {
  test.setTimeout(120000);
  await login(page, borrower.user.email);
  await page.goto(`/items/${itemId}`);
  await page.getByLabel('Start date').fill(new Date().toISOString().slice(0, 10));
  await page.getByLabel('End date').fill(new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10));
  const submission = page.waitForResponse(
    (response) =>
      response.url().includes('/api/v1/borrow-requests') && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Send request' }).click({ position: { x: 10, y: 10 } });
  const submitted = await submission;
  expect(submitted.status(), await submitted.text()).toBe(201);
  await expect(page.getByText('Request sent')).toBeVisible();
  const created = await api.get('/api/v1/borrow-requests/sent', {
    headers: { Authorization: `Bearer ${borrower.accessToken}` },
  });
  requestId = (await created.json()).data.requests[0]._id;

  const lenderContext = await browser.newContext();
  const lenderPage = await lenderContext.newPage();
  await login(lenderPage, lender.user.email);
  await lenderPage.goto(`/borrowing/${requestId}`);
  await lenderPage.getByRole('button', { name: 'Approve request' }).click();
  await lenderPage.getByRole('button', { name: 'Confirm handover' }).click();
  await page.goto(`/borrowing/${requestId}`);
  await page.getByRole('button', { name: 'Confirm handover' }).click();
  await page.getByRole('button', { name: 'Confirm return' }).click();
  await lenderPage.reload();
  await lenderPage.getByRole('button', { name: 'Confirm return' }).click();

  await page.reload();
  await expect(page.getByText('Review your transaction partner')).toBeVisible();
  await page.getByLabel(/Comment/).fill('Clear communication and a smooth local demo.');
  await page.getByRole('button', { name: 'Submit review' }).click();
  await expect(page.getByText('Review submitted.')).toBeVisible();
  await lenderPage.getByLabel(/Comment/).fill('Returned the item in good condition.');
  await lenderPage.getByRole('button', { name: 'Submit review' }).click();
  await expect(lenderPage.getByText('Review submitted.')).toBeVisible();

  const notifications = await api.get('/api/v1/notifications', {
    headers: { Authorization: `Bearer ${borrower.accessToken}` },
  });
  expect(notifications.status()).toBe(200);
  expect((await notifications.json()).data.notifications.length).toBeGreaterThan(0);
  if (testInfo.project.name === 'chromium') {
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    const screenshots = path.resolve('assets/screenshots');
    await mkdir(screenshots, { recursive: true });
    await page.screenshot({ path: path.join(screenshots, 'local-demo-dashboard.png'), fullPage: true });
  }
  await lenderContext.close();
});

test('listing image upload and removal work in isolated local storage', async ({ page, api }) => {
  test.setTimeout(60000);
  await login(page, lender.user.email);
  await page.goto('/items/new');
  await page.getByLabel('Title').fill('Local image demo');
  await page.getByLabel('Description').fill('A generated Playwright fixture.');
  await page.locator('select[name="category"]').selectOption('other');
  await page.getByLabel('City').fill('Pune');
  await page.getByLabel('Area').fill('Demo');
  await page.locator('select[name="community"]').selectOption(communityId);
  await page.getByLabel('Available from').fill(new Date().toISOString().slice(0, 10));
  await page
    .getByLabel('Available until')
    .fill(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
  await page.locator('input[type=file]').setInputFiles({
    name: 'demo.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/5Z8AAAAASUVORK5CYII=',
      'base64',
    ),
  });
  await page.getByRole('button', { name: 'Create listing' }).click();
  await expect(page.getByRole('heading', { name: 'Local image demo' })).toBeVisible();

  const listings = await api.get('/api/v1/items/my-listings', {
    headers: { Authorization: `Bearer ${lender.accessToken}` },
  });
  const uploaded = (await listings.json()).data.items.find((entry) => entry.title === 'Local image demo');
  expect(uploaded?.images).toHaveLength(1);
  const image = await api.get(`/api/v1/items/${uploaded._id}/images/${uploaded.images[0].id}`, {
    headers: { Authorization: `Bearer ${lender.accessToken}` },
  });
  expect(image.status()).toBe(200);
  await page.goto(`/items/${uploaded._id}/edit`);
  await page.locator('input[type=checkbox]').check({ force: true });
  await page.getByRole('button', { name: 'Save changes' }).click();
  const after = await api.get(`/api/v1/items/${uploaded._id}`, {
    headers: { Authorization: `Bearer ${lender.accessToken}` },
  });
  expect((await after.json()).data.item.images).toHaveLength(0);
});

test('unauthenticated users are redirected and protected APIs reject access', async ({ page, api }) => {
  await page.goto('/admin');
  await expect(page).toHaveURL(/login/);
  const protectedResponse = await api.get('/api/v1/dashboard/summary');
  expect(protectedResponse.status()).toBe(401);
});
