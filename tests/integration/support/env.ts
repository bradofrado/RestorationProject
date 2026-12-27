const isExternal = process.env.INTEGRATION_DB === 'external';

/** The database in devops/docker-compose.test.yml, unless another is given */
export const TEST_DATABASE_URL =
  (isExternal && process.env.INTEGRATION_DATABASE_URL) ||
  'postgresql://postgres:password@localhost:55433/restoration_test';

/** Real credentials are left out, so that a test can never reach a real service */
export const TEST_ENV = {
  NODE_ENV: 'test',
  DATABASE_URL: TEST_DATABASE_URL,
  CLERK_SECRET_KEY: '',
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: '',
  BLOB_READ_WRITE_TOKEN: '',
  MCP_RESOURCE_URL: 'https://witnesses.test/mcp',
};
