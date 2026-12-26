import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { TEST_ENV } from './tests/integration/support/env';

export default defineConfig({
  resolve: {
    alias: { '~': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // The routers import a few components, and tsconfig.json leaves JSX to Next.js
  oxc: { jsx: { runtime: 'automatic' } },
  test: {
    environment: 'node',
    include: ['tests/integration/**/*.int.test.ts'],
    globalSetup: ['tests/integration/support/global-setup.ts'],
    setupFiles: ['tests/integration/support/setup.ts'],
    env: TEST_ENV,
    // Events belong to the whole site, so tests would see each other's
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
