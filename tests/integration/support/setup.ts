import { afterAll, beforeEach, vi } from 'vitest';
import { prisma } from '~/server/db';
import { seedUsers } from '../fixtures/users';
import { clearTables } from './database';
import { revalidated } from './revalidated';

vi.mock('~/server/auth', async () => {
  const { requestSession } = await import('./session');
  return {
    getServerAuthSession: () =>
      Promise.resolve(requestSession.getStore() ?? null),
  };
});

vi.mock('next/cache', async () => {
  const { revalidated } = await import('./revalidated');
  return { revalidatePath: (path: string) => revalidated.add(path) };
});

// CI does not build its native part, and no test here checks a password
vi.mock('argon2', () => ({ default: {} }));

beforeEach(async () => {
  await clearTables(prisma);
  await seedUsers();
  revalidated.clear();
});

afterAll(() => prisma.$disconnect());
