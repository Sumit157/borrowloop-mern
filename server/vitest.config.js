import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    env: {
      NODE_ENV: 'test',
      JWT_ACCESS_SECRET: 'test-access-secret-not-for-production',
      JWT_REFRESH_SECRET: 'test-refresh-secret-not-for-production',
      CLIENT_URL: 'http://localhost:5173',
    },
    // First run downloads the in-memory MongoDB binary.
    hookTimeout: 120000,
    testTimeout: 30000,
  },
});
