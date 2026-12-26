import { type PrismaClient } from '@prisma/client';

const TEST_DATABASE = 'restoration_test';

/** Call this before anything that writes, because the suite clears every table */
export const assertTestDatabase = async (db: PrismaClient) => {
  const [row] = await db.$queryRaw<
    { name: string }[]
  >`SELECT current_database()::text AS name`;
  if (row?.name !== TEST_DATABASE) {
    throw new Error(
      `Integration tests clear every table, so they only run on a database named ${TEST_DATABASE}, not ${
        row?.name ?? 'an unknown one'
      }`
    );
  }
};

export const clearTables = async (db: PrismaClient) => {
  await assertTestDatabase(db);
  const tables = await db.$queryRaw<{ name: string }[]>`
    SELECT quote_ident(tablename) AS name FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await db.$executeRawUnsafe(
    `TRUNCATE ${tables.map(({ name }) => name).join(', ')} RESTART IDENTITY`
  );
};
