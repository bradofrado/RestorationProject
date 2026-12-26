import { describe, expect, test } from 'vitest';
import { REFUSALS } from '~/server/accounts';
import { prisma } from '~/server/db';
import { seedEvent } from '../fixtures/events';
import {
  createUser,
  getClerkId,
  readUsers,
  seedOldUser,
} from '../fixtures/users';
import { as, asClerkUser, refusal } from '../support/client';
import { fakeClerk } from '../support/fake-clerk';

const signIn = (clerkId: string) =>
  asClerkUser(clerkId).home.getSecretMessage.query();

const verified = (address: string) => ({ address, isVerified: true });
const unverified = (address: string) => ({ address, isVerified: false });

/** Signs in, and checks that it was refused and that nothing was written */
const expectRefusal = async (clerkId: string, message: string) => {
  const before = await readUsers();
  expect(await refusal(signIn(clerkId))).toEqual({
    code: 'UNAUTHORIZED',
    message,
  });
  expect(await readUsers()).toEqual(before);
};

describe('an imported account', () => {
  test.each(['user', 'edit', 'admin'])(
    'with the role %s keeps its id and role',
    async (role) => {
      const old = await seedOldUser({ role });
      const { id: clerkId } = fakeClerk.addUser({
        externalId: old.id,
        emails: [unverified(old.email)],
      });
      const before = await prisma.user.count();

      await signIn(clerkId);

      expect(
        await prisma.user.findUniqueOrThrow({ where: { id: old.id } })
      ).toEqual({ ...old, clerkId });
      expect(await prisma.user.count()).toBe(before);
    }
  );

  test('is not linked again when it already has a sign-in', async () => {
    const old = await seedOldUser({ role: 'edit', clerkId: 'clerk-first' });
    const { id } = fakeClerk.addUser({
      externalId: old.id,
      emails: [unverified(old.email)],
    });
    await expectRefusal(id, REFUSALS.unverified);
  });
});

describe('an account with the same email', () => {
  test('is linked when the email is verified and the role is user', async () => {
    const old = await seedOldUser({ email: 'Old@Example.com' });
    const { id: clerkId } = fakeClerk.addUser({
      emails: [verified('old@example.com')],
    });

    await signIn(clerkId);

    expect(
      await prisma.user.findUniqueOrThrow({ where: { id: old.id } })
    ).toEqual({ ...old, clerkId });
  });

  test('is linked by an address that is not the primary one', async () => {
    const old = await seedOldUser();
    const { id: clerkId } = fakeClerk.addUser({
      emails: [verified('new@example.com'), verified(old.email)],
    });
    await signIn(clerkId);
    expect(await prisma.user.findUnique({ where: { clerkId } })).toMatchObject({
      id: old.id,
    });
  });

  test.each(['edit', 'admin'])(
    'is refused when its role is %s',
    async (role) => {
      const old = await seedOldUser({ role });
      const { id } = fakeClerk.addUser({ emails: [verified(old.email)] });
      await expectRefusal(id, REFUSALS.privileged);
    }
  );

  test('is refused when a second address belongs to an admin', async () => {
    const { email } = await seedOldUser({ role: 'admin' });
    const { id } = fakeClerk.addUser({
      emails: [verified('new@example.com'), verified(email)],
    });
    await expectRefusal(id, REFUSALS.privileged);
  });

  test('is refused when the email is not verified', async () => {
    const old = await seedOldUser();
    const { id } = fakeClerk.addUser({ emails: [unverified(old.email)] });
    await expectRefusal(id, REFUSALS.unverified);
  });

  test('is refused when it has another sign-in', async () => {
    const { id } = fakeClerk.addUser({
      emails: [verified(createUser('user').email)],
    });
    await expectRefusal(id, REFUSALS.linked);
  });

  test('does not match an email that only looks like it', async () => {
    // In SQL patterns, _ stands for any character
    const old = await seedOldUser({ email: 'jo.x@example.com' });
    const { id: clerkId } = fakeClerk.addUser({
      emails: [verified('jo_x@example.com')],
    });
    await signIn(clerkId);
    expect(
      await prisma.user.findUniqueOrThrow({ where: { id: old.id } })
    ).toEqual(old);
    expect(await prisma.user.findUnique({ where: { clerkId } })).not.toBeNull();
  });
});

describe('someone new', () => {
  test('gets an account with the role user, once', async () => {
    const { id: clerkId } = fakeClerk.addUser({
      fullName: 'New Person',
      emails: [verified('new@example.com')],
    });
    await signIn(clerkId);
    await signIn(clerkId);

    expect(await prisma.user.findMany({ where: { clerkId } })).toMatchObject([
      {
        name: 'New Person',
        email: 'new@example.com',
        role: 'user',
        password: '!',
      },
    ]);
    // Later requests only read the database
    expect(fakeClerk.lookups).toBe(1);
  });

  test('is named after the email when Clerk has no name', async () => {
    const { id: clerkId } = fakeClerk.addUser({
      emails: [verified('new@example.com')],
    });
    await signIn(clerkId);
    expect(await prisma.user.findUnique({ where: { clerkId } })).toMatchObject({
      name: 'new',
    });
  });

  test('gets one account when several requests arrive at once', async () => {
    const { id: clerkId } = fakeClerk.addUser({
      emails: [verified('new@example.com')],
    });
    await Promise.all(Array.from({ length: 5 }, () => signIn(clerkId)));
    expect(await prisma.user.count({ where: { clerkId } })).toBe(1);
  });

  test('is refused without a verified email', async () => {
    const { id } = fakeClerk.addUser({
      emails: [unverified('new@example.com')],
    });
    await expectRefusal(id, REFUSALS.unverified);
  });
});

test('someone who is refused can still read what is public', async () => {
  const { id } = fakeClerk.addUser({
    emails: [unverified('new@example.com')],
  });
  expect(await asClerkUser(id).page.getPages.query()).toEqual([]);
});

test('someone signed out is refused, and Clerk is not asked', async () => {
  const { home } = as('signed out');
  expect(await refusal(home.getSecretMessage.query())).toEqual({
    code: 'UNAUTHORIZED',
    message: 'UNAUTHORIZED',
  });
  expect(fakeClerk.lookups).toBe(0);
});

test('lowering a role works on the next request', async () => {
  const { id } = await seedEvent();
  const { timeline, history } = as('edit');
  await history.getChanges.query({});

  await prisma.user.update({
    where: { clerkId: getClerkId('edit') },
    data: { role: 'user' },
  });

  expect(await refusal(history.getChanges.query({}))).toMatchObject({
    code: 'UNAUTHORIZED',
  });
  expect(
    await refusal(
      timeline.updateTimeline.mutate({ id, version: 0, text: 'Changed' })
    )
  ).toMatchObject({ code: 'UNAUTHORIZED' });
  expect(await prisma.change.count()).toBe(0);
});
