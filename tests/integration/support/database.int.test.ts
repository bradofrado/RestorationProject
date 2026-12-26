import { PrismaClient } from '@prisma/client';
import { expect, test } from 'vitest';
import { assertTestDatabase, clearTables } from './database';
import { TEST_DATABASE_URL } from './env';

test('the suite refuses a database with another name', async () => {
  const url = new URL(TEST_DATABASE_URL);
  url.pathname = '/postgres';
  const db = new PrismaClient({ datasourceUrl: url.href });
  const message = 'only run on a database named restoration_test, not postgres';
  try {
    await expect(assertTestDatabase(db)).rejects.toThrow(message);
    await expect(clearTables(db)).rejects.toThrow(message);
  } finally {
    await db.$disconnect();
  }
});
