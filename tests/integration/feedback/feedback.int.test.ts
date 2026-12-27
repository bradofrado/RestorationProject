import { describe, expect, test, vi } from 'vitest';
import { prisma } from '~/server/db';
import { readChanges, readStoredValues } from '../fixtures/changes';
import { seedEvent } from '../fixtures/events';
import { getClerkId, ROLES } from '../fixtures/users';
import { as, refusal, type Visitor } from '../support/client';
import { fakeClerk } from '../support/fake-clerk';
import { claudeFor, sendMcp } from '../support/mcp';

const HOUR = 60 * 60 * 1000;

const input = {
  kind: 'missing_capability',
  goal: 'Attach a photo of a journal page',
  detail: 'No tool takes images. One that does would have helped',
  blocked: true,
} as const;

const readFeedback = () =>
  prisma.feedback.findMany({ orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });

const seedFeedback = (count: number, userId: string, age = 0) =>
  prisma.feedback.createMany({
    data: Array.from({ length: count }, (_, i) => ({
      ...input,
      goal: `Goal ${i}`,
      userId,
      clientName: 'Claude',
      // The last one is the newest
      createdAt: new Date(Date.now() - age - (count - i) * 1000),
    })),
  });

const expectNothingSaved = async <T>(run: () => Promise<T>) => {
  const before = await readFeedback();
  const result = await run();
  expect(await readFeedback()).toEqual(before);
  return result;
};

describe('send_feedback', () => {
  test.each(ROLES)('saves what the role %s sends', async (role) => {
    const start = Date.now();
    expect(
      await claudeFor(role).ask('send_feedback', {
        ...input,
        goal: `  ${input.goal}\n`,
        toolsTried: ['add_events', 'no_such_tool'],
        fromUser: true,
      })
    ).toEqual({ sent: true, message: "Sent to the site's team." });

    const saved = await readFeedback();
    expect(saved).toEqual([
      {
        ...input,
        id: expect.any(String) as string,
        userId: `test-${role}`,
        clientName: 'Claude',
        toolsTried: ['add_events', 'no_such_tool'],
        fromUser: true,
        createdAt: expect.any(Date) as Date,
      },
    ]);
    expect(saved[0]?.createdAt.getTime()).toBeGreaterThanOrEqual(start);
  });

  test('needs neither the tools nor who asked', async () => {
    await claudeFor('user').ask('send_feedback', input);
    expect(await readFeedback()).toMatchObject([
      { toolsTried: [], fromUser: false },
    ]);
  });

  test('accepts the longest texts', async () => {
    const longest = {
      goal: 'a'.repeat(300),
      detail: 'b'.repeat(1000),
      toolsTried: Array.from({ length: 10 }, (_, i) => `tool_${i}`),
    };
    await claudeFor('user').ask('send_feedback', { ...input, ...longest });
    expect(await readFeedback()).toMatchObject([longest]);
  });

  test('adds nothing to the history, and changes nothing on the site', async () => {
    await seedEvent();
    const before = [await readStoredValues(), await readChanges()];
    await claudeFor('admin').ask('send_feedback', input);
    expect([await readStoredValues(), await readChanges()]).toEqual(before);
    const { changes } = await as('admin').history.getChanges.query({});
    expect(changes).toEqual([]);
  });

  test('keeps the text out of the logs', async () => {
    const spies = (['log', 'info', 'warn', 'error'] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => undefined)
    );
    try {
      await claudeFor('user').ask('send_feedback', input);
      const logged = JSON.stringify([
        spies.flatMap(({ mock }) => mock.calls),
        await prisma.logging.findMany(),
      ]);
      expect(logged).not.toContain(input.goal);
      expect(logged).not.toContain(input.detail);
    } finally {
      spies.forEach((spy) => spy.mockRestore());
    }
  });

  test.each([
    ['an empty goal', { goal: '' }, 'goal'],
    ['a goal of only spaces', { goal: '   ' }, 'goal'],
    ['a goal that is too long', { goal: 'a'.repeat(301) }, 'goal'],
    ['an empty detail', { detail: '' }, 'detail'],
    ['a detail that is too long', { detail: 'a'.repeat(1001) }, 'detail'],
    ['an unknown kind', { kind: 'praise' }, 'kind'],
    ['too many tools', { toolsTried: Array(11).fill('a') }, 'toolsTried'],
    ['no answer to blocked', { blocked: undefined }, 'blocked'],
  ])('refuses %s, and says where', async (_, fields, field) => {
    const message = await expectNothingSaved(() =>
      claudeFor('user').refusal('send_feedback', { ...input, ...fields })
    );
    expect(message).toContain(field);
  });

  test('refuses someone without a token, or who is banned', async () => {
    await expectNothingSaved(async () => {
      const { status } = await sendMcp(null, 'tools/call', {
        name: 'send_feedback',
        arguments: input,
      });
      expect(status).toBe(401);
      fakeClerk.ban(getClerkId('user'));
      expect(await claudeFor('user').refusal('send_feedback', input)).toContain(
        'This account was blocked'
      );
    });
  });
});

describe('the limit of 20 in 24 hours', () => {
  const LIMIT_MESSAGE =
    'One person can send feedback 20 times in 24 hours, so this was not sent. Try again tomorrow';

  test('refuses the 21st, but not from someone else', async () => {
    await seedFeedback(19, 'test-user', 23 * HOUR);
    await claudeFor('user').ask('send_feedback', input);
    expect(
      await expectNothingSaved(() =>
        claudeFor('user').refusal('send_feedback', input)
      )
    ).toBe(LIMIT_MESSAGE);

    await claudeFor('edit').ask('send_feedback', input);
    expect(await readFeedback()).toHaveLength(21);
  });

  test('does not count what is older than a day', async () => {
    await seedFeedback(20, 'test-user', 24 * HOUR);
    await claudeFor('user').ask('send_feedback', input);
    expect(await readFeedback()).toHaveLength(21);
  });

  test('counts calls that arrive at the same time', async () => {
    await seedFeedback(17, 'test-user');
    const answers = await Promise.all(
      Array.from({ length: 8 }, () =>
        claudeFor('user').call('send_feedback', input)
      )
    );
    expect(answers.filter(({ answer }) => answer)).toHaveLength(3);
    expect(answers.flatMap(({ refusal }) => refusal ?? [])).toEqual(
      Array(5).fill(LIMIT_MESSAGE)
    );
    expect(await readFeedback()).toHaveLength(20);
  });
});

describe('reading it', () => {
  const read = as('admin').feedback.getFeedback;

  test('admins see everything, newest first, without emails', async () => {
    await seedFeedback(1, 'test-edit', HOUR);
    await claudeFor('user').ask('send_feedback', {
      ...input,
      kind: 'suggestion',
      fromUser: true,
    });
    const { feedback, nextCursor } = await read.query({});
    expect(feedback).toMatchObject([
      {
        ...input,
        kind: 'suggestion',
        fromUser: true,
        clientName: 'Claude',
        senderName: 'Test user',
      },
      { goal: 'Goal 0', senderName: 'Test edit' },
    ]);
    expect(nextCursor).toBeUndefined();
    expect(JSON.stringify(feedback)).not.toContain('@');
  });

  test('filters by kind', async () => {
    await seedFeedback(1, 'test-user');
    await claudeFor('user').ask('send_feedback', { ...input, kind: 'error' });
    const { feedback } = await read.query({ kind: 'error' });
    expect(feedback).toMatchObject([{ kind: 'error', goal: input.goal }]);
    expect((await read.query({ kind: 'confusing' })).feedback).toEqual([]);
  });

  test('comes in pages of 30', async () => {
    await seedFeedback(31, 'test-user');
    const first = await read.query({});
    expect(first.feedback).toHaveLength(30);
    expect(first.feedback[0]?.goal).toBe('Goal 30');
    const second = await read.query({ cursor: first.nextCursor });
    expect(second.feedback.map(({ goal }) => goal)).toEqual(['Goal 0']);
    expect(second.nextCursor).toBeUndefined();
  });

  test.each<[Visitor, string]>([
    ['signed out', 'UNAUTHORIZED'],
    ['user', 'Only admins can do this'],
    ['edit', 'Only admins can do this'],
  ])('someone %s cannot', async (visitor, message) => {
    await seedFeedback(1, 'test-user');
    expect(await refusal(as(visitor).feedback.getFeedback.query({}))).toEqual({
      code: 'UNAUTHORIZED',
      message,
    });
  });
});
