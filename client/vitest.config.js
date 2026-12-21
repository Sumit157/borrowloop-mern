import { defineConfig } from 'vitest/config';

// Client unit tests are DOM-free by design (stores, guards and pure handlers
// run in node; the browser behaviour is covered by the CDP e2e suites), so no
// jsdom or React plugin is needed.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.js'],
  },
});
