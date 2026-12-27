import { describe, expect, test } from 'vitest';
import { prisma } from '~/server/db';
import { createUser, readUsers, seedOldUser } from '../fixtures/users';
import { as, refusal, type Visitor } from '../support/client';

const NOT_ADMINS: [Visitor, string][] = [
  ['signed out', 'UNAUTHORIZED'],
  ['user', 'Only admins can do this'],
  ['edit', 'Only admins can do this'],
];

const { people } = as('admin');

const search = async (text: string) =>
  (await people.search.query(text)).people.map(({ id }) => id);

const readLogs = () => prisma.logging.findMany();

describe('search', () => {
  test('lists admins and editors first, without private columns', async () => {
    expect(await people.search.query('')).toEqual({
      people: [createUser('admin'), createUser('edit'), createUser('user')],
      hasMore: false,
    });
  });

  test('finds people by a part of their name or email', async () => {
    await seedOldUser({ name: 'Dana Field', email: 'dana@elsewhere.org' });
    expect(await search('dana f')).toEqual(['old']);
    expect(await search(' ELSEWHERE ')).toEqual(['old']);
    expect(await search('nobody')).toEqual([]);
  });

  test('stops at 50 people, and says that there are more', async () => {
    await prisma.user.createMany({
      data: Array.from({ length: 50 }, (_, i) => ({
        name: `Person ${i}`,
        email: `person-${i}@example.com`,
        password: '!',
      })),
    });
    const { people: found, hasMore } = await people.search.query('');
    expect(found).toHaveLength(50);
    expect(hasMore).toBe(true);
  });
});

describe('changeRole', () => {
  test('changes the role, and logs who did it without an email', async () => {
    await people.changeRole.mutate({ userId: 'test-user', role: 'edit' });

    expect(
      await prisma.user.findUnique({ where: { id: 'test-user' } })
    ).toMatchObject({ role: 'edit' });
    expect(await readLogs()).toMatchObject([
      {
        type: 'INFO',
        userId: 'test-admin',
        message: 'ChangeRole: test-user from user to edit',
      },
    ]);
    // It works on their next request
    await as('user').history.getChanges.query({});
  });

  test('takes a role away on the next request', async () => {
    await as('edit').history.getChanges.query({});
    await people.changeRole.mutate({ userId: 'test-edit', role: 'user' });
    expect(
      await refusal(as('edit').history.getChanges.query({}))
    ).toMatchObject({ code: 'UNAUTHORIZED' });
  });

  test('logs nothing when the role stays the same', async () => {
    await people.changeRole.mutate({ userId: 'test-edit', role: 'edit' });
    await people.changeRole.mutate({ userId: 'test-admin', role: 'admin' });
    expect(await readLogs()).toEqual([]);
  });

  test.each([
    [
      'their own admin role',
      { userId: 'test-admin', role: 'edit' as const },
      'BAD_REQUEST',
      'You cannot remove your own admin role',
    ],
    [
      'someone who does not exist',
      { userId: 'nobody', role: 'edit' as const },
      'NOT_FOUND',
      'This person does not exist',
    ],
  ])('refuses to change %s', async (_, input, code, message) => {
    const before = await readUsers();
    expect(await refusal(people.changeRole.mutate(input))).toEqual({
      code,
      message,
    });
    expect(await readUsers()).toEqual(before);
    expect(await readLogs()).toEqual([]);
  });

  test('refuses a role that does not exist', async () => {
    const before = await readUsers();
    const role = 'owner' as 'admin';
    expect(
      await refusal(people.changeRole.mutate({ userId: 'test-user', role }))
    ).toMatchObject({ code: 'BAD_REQUEST' });
    expect(await readUsers()).toEqual(before);
  });
});

describe.each(NOT_ADMINS)('someone %s', (visitor, message) => {
  const refused = { code: 'UNAUTHORIZED', message };

  test('cannot see people', async () => {
    expect(await refusal(as(visitor).people.search.query(''))).toEqual(refused);
  });

  test('cannot change a role, including their own', async () => {
    const before = await readUsers();
    for (const userId of ['test-user', 'test-edit', 'test-admin']) {
      const input = { userId, role: 'admin' as const };
      expect(
        await refusal(as(visitor).people.changeRole.mutate(input))
      ).toEqual(refused);
    }
    expect(await readUsers()).toEqual(before);
    expect(await readLogs()).toEqual([]);
  });
});
