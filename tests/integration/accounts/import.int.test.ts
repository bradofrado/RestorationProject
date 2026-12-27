import { describe, expect, test, vi } from 'vitest';
import { prisma } from '~/server/db';
import {
  type ImportClerk,
  importAccounts,
} from '../../../scripts/import-accounts';
import { OLD_PASSWORD, readUsers, seedOldUser } from '../fixtures/users';
import { asClerkUser } from '../support/client';
import { createClerkError, fakeClerk } from '../support/fake-clerk';

/** The accounts from `seedUsers` already use Clerk, so they are skipped */
const ALREADY = 3;

const run = async ({ write = true, isConfirmed = true } = {}) => {
  const lines: string[] = [];
  const confirm = vi.fn(() => Promise.resolve(isConfirmed));
  const counts = await importAccounts({
    db: prisma,
    clerk: fakeClerk.client as unknown as ImportClerk,
    write,
    confirm,
    log: (line) => lines.push(line),
  });
  return { counts, confirm, output: lines.join('\n') };
};

test('a dry run creates nothing', async () => {
  await seedOldUser({ role: 'admin' });
  const { counts, confirm, output } = await run({ write: false });

  expect(counts).toEqual({ created: 1, skipped: ALREADY, problems: 0 });
  expect(output).toContain(
    'Would create old, Old account <old@example.com>, admin'
  );
  expect(confirm).not.toHaveBeenCalled();
  expect(fakeClerk.created).toEqual([]);
});

test('sends the id, the password hash and an unverified email', async () => {
  await seedOldUser();
  const before = await readUsers();
  const { counts, output } = await run();

  expect(counts).toEqual({ created: 1, skipped: ALREADY, problems: 0 });
  expect(fakeClerk.created).toEqual([
    {
      externalId: 'old',
      emailAddress: ['old@example.com'],
      emailAddressIdentificationStatus: ['reserved'],
      passwordDigest: OLD_PASSWORD,
      passwordHasher: 'argon2id',
    },
  ]);
  expect(await readUsers()).toEqual(before);
  // Ordinary accounts need no decision, so their emails stay private
  expect(output).not.toContain('old@example.com');
  expect(output).not.toContain(OLD_PASSWORD);
});

test('an imported editor signs in to the same account', async () => {
  await seedOldUser({ role: 'edit' });
  await run();
  const { data } = await fakeClerk.client.users.getUserList({
    externalId: ['old'],
  });
  const clerkId = data[0]?.id ?? '';

  await asClerkUser(clerkId).history.getChanges.query({});

  expect(await prisma.user.findUnique({ where: { clerkId } })).toMatchObject({
    id: 'old',
    role: 'edit',
  });
});

test('running it again skips what is already in Clerk', async () => {
  await seedOldUser();
  await run();
  expect((await run()).counts).toEqual({
    created: 0,
    skipped: ALREADY + 1,
    problems: 0,
  });
  expect(fakeClerk.created).toHaveLength(1);
});

describe.each(['edit', 'admin'])('an account with the role %s', (role) => {
  test('is only created after the owner confirms it', async () => {
    await seedOldUser({ role });
    const refused = await run({ isConfirmed: false });
    expect(refused.confirm).toHaveBeenCalledTimes(1);
    expect(refused.counts.created).toBe(0);
    expect(fakeClerk.created).toEqual([]);

    expect((await run()).counts.created).toBe(1);
  });

  test('is a problem when someone signed up with its email', async () => {
    await seedOldUser({ role });
    fakeClerk.addUser({
      emails: [{ address: 'old@example.com', isVerified: true }],
    });
    const { counts, output } = await run();
    expect(counts).toMatchObject({ created: 0, problems: 1 });
    expect(output).toContain('someone already signed up in Clerk');
  });
});

test('a user who signed up in Clerk before the import is skipped', async () => {
  await seedOldUser();
  fakeClerk.addUser({
    emails: [{ address: 'old@example.com', isVerified: true }],
  });
  expect((await run()).counts).toEqual({
    created: 0,
    skipped: ALREADY + 1,
    problems: 0,
  });
});

test('reports accounts that Clerk cannot take', async () => {
  await seedOldUser({ password: '!' });
  await seedOldUser({ id: 'twin-1', email: 'twin@example.com' });
  await seedOldUser({ id: 'twin-2', email: 'Twin@example.com' });
  const { counts, output } = await run();
  expect(counts).toMatchObject({ created: 0, problems: 3 });
  expect(output).toContain('PROBLEM old: Clerk cannot read this password');
  expect(output).toContain('PROBLEM twin-1: another account has the same');
});

test('names the older kind of hash', async () => {
  await seedOldUser({ password: OLD_PASSWORD.replace('2id', '2i') });
  await run();
  expect(fakeClerk.created).toMatchObject([{ passwordHasher: 'argon2i' }]);
});

test('continues after an account that fails', async () => {
  await seedOldUser({ id: 'a', email: 'a@example.com' });
  await seedOldUser({ id: 'b', email: 'b@example.com' });
  fakeClerk.failures = [createClerkError(422, 'Not a valid email')];
  const { counts, output } = await run();
  expect(counts).toMatchObject({ created: 1, problems: 1 });
  expect(output).toContain('PROBLEM a: Not a valid email');
});

test('tries again when Clerk is busy', async () => {
  await seedOldUser();
  const busy = createClerkError(429, 'Too many requests');
  busy.retryAfter = 0;
  fakeClerk.failures = [busy, busy];
  expect((await run()).counts).toMatchObject({ created: 1, problems: 0 });
});
