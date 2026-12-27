import { afterAll, beforeEach, vi } from 'vitest';
import { prisma } from '~/server/db';
import { getClerkId, ROLES, seedUsers } from '../fixtures/users';
import { clearTables } from './database';
import { fakeClerk } from './fake-clerk';
import { revalidated } from './revalidated';

vi.mock('@clerk/nextjs/server', async () => {
  const { fakeClerk } = await import('./fake-clerk');
  const { tokenVerifier } = await import('./tokens');
  return {
    auth: fakeClerk.auth,
    currentUser: fakeClerk.currentUser,
    clerkClient: () =>
      Promise.resolve({ ...fakeClerk.client, ...tokenVerifier }),
  };
});

vi.mock('next/cache', async () => {
  const { revalidated } = await import('./revalidated');
  return { revalidatePath: (path: string) => revalidated.add(path) };
});

beforeEach(async () => {
  await clearTables(prisma);
  fakeClerk.reset();
  // Without an email, so that tests can still use those of the accounts
  ROLES.forEach((role) =>
    fakeClerk.addUser({ id: getClerkId(role), emails: [] })
  );
  await seedUsers();
  revalidated.clear();
});

afterAll(() => prisma.$disconnect());
