import { defineConfig, devices } from '@playwright/test';

// Keep E2E listeners separate from the normal local demo ports 5000/5173.
const apiPort = 5001;
const clientPort = 5174;
const baseURL = `http://127.0.0.1:${clientPort}`;
const apiURL = `http://127.0.0.1:${apiPort}`;
process.env.BORROWLOOP_E2E_API_URL = apiURL;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'node tests/e2e/local-stack.mjs',
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120000,
    stdout: 'pipe',
    stderr: 'pipe',
    env: {
      ...process.env,
      BORROWLOOP_E2E_API_URL: apiURL,
      BORROWLOOP_E2E_API_PORT: String(apiPort),
      BORROWLOOP_E2E_CLIENT_PORT: String(clientPort),
    },
  },
});
