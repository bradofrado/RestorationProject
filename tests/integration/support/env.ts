const isExternal = process.env.INTEGRATION_DB === 'external';

/** The database in devops/docker-compose.test.yml, unless another is given */
export const TEST_DATABASE_URL =
  (isExternal && process.env.INTEGRATION_DATABASE_URL) ||
  'postgresql://postgres:password@localhost:55433/restoration_test';

/** Real credentials are left out, so that a test can never reach a real service */
export const TEST_ENV = {
  NODE_ENV: 'test',
  DATABASE_URL: TEST_DATABASE_URL,
  NEXTAUTH_SECRET: 'integration',
  NEXTAUTH_URL: 'http://localhost:3000',
  DISCORD_CLIENT_ID: '',
  DISCORD_CLIENT_SECRET: '',
  BLOB_READ_WRITE_TOKEN: '',
};
