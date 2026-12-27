import { type Prisma, PrismaClient } from '@prisma/client';
import { env } from '~/env.mjs';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log:
      env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
  });

if (env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

/** The database, or a transaction that is already open on it */
export type Db = PrismaClient | Prisma.TransactionClient;

/** A batch of 50 events takes many queries. Prisma allows 5 seconds. */
export const TRANSACTION_OPTIONS = { timeout: 30_000 };

/** Runs everything or nothing, and joins the transaction that `db` may be */
export const inTransaction = <T>(
  db: Db,
  run: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> =>
  '$transaction' in db && db.$transaction
    ? db.$transaction(run, TRANSACTION_OPTIONS)
    : run(db);
