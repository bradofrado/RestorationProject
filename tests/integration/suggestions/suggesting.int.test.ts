import { describe, expect, test } from 'vitest';
import { prisma } from '~/server/db';
import { MAX_OPEN_SUGGESTIONS } from '~/utils/types/suggestions';
import {
  readChanges,
  readLastChange,
  readStoredValues,
} from '../fixtures/changes';
import { readEvent, seedEvent, seedTopic } from '../fixtures/events';
import {
  createSuggestion,
  source,
  suggestDeletion,
  suggestUpdate,
} from '../fixtures/suggestions';
import { ROLES } from '../fixtures/users';
import { as, refusal } from '../support/client';
import { claudeFor } from '../support/mcp';
import { revalidated } from '../support/revalidated';

const { suggestions } = as('user');

const expectNoChange = async <T>(run: () => Promise<T>) => {
  const before = [await readStoredValues(), await readChanges()];
  const result = await run();
  expect([await readStoredValues(), await readChanges()]).toEqual(before);
  expect(revalidated.size).toBe(0);
  return result;
};

const forClaude = (topicId: number) => ({
  events: [
    {
      date: '1829-05-15',
      text: 'Oliver Cowdery is baptized',
      topicIds: [topicId],
      links: [{ link: source, quote: 'I was baptized' }],
    },
  ],
  reason: 'It is missing',
});

describe('the form on the website', () => {
  test.each(ROLES)('saves what the role %s sends for review', async (role) => {
    const topic = await seedTopic();
    const before = await readStoredValues();
    const { changeId } = await as(role).suggestions.suggestEvent.mutate(
      createSuggestion([topic.id])
    );

    expect(await readStoredValues()).toEqual(before);
    expect(revalidated.size).toBe(0);
    expect(await readLastChange()).toMatchObject({
      id: changeId,
      status: 'PENDING',
      via: 'WEBSITE',
      authorId: `test-${role}`,
      reason: 'It is missing',
      summary: 'added the event “Oliver Cowdery is baptized”',
      appliedAt: null,
      reviewerId: null,
      entries: [
        {
          op: 'create',
          entityId: null,
          before: null,
          after: {
            date: '1829-05-15T12:00:00.000Z',
            links: JSON.stringify([{ link: source, note: 'Page 4' }]),
            topicIds: [topic.id],
          },
          evidence: { quotes: [{ link: source, quote: 'I was baptized' }] },
        },
      ],
    });
  });

  test('is not for someone who is signed out', async () => {
    const topic = await seedTopic();
    const request = () =>
      as('signed out').suggestions.suggestEvent.mutate(
        createSuggestion([topic.id])
      );
    expect(await expectNoChange(() => refusal(request()))).toMatchObject({
      code: 'UNAUTHORIZED',
    });
  });

  test.each([
    [{ date: '1829-02-30' }, 'is not a date'],
    [{ endDate: '1829-01-01' }, 'cannot be before'],
    [{ links: [{ link: 'javascript:alert(1)' }] }, 'must start with https://'],
    [{ topicIds: [999] }, 'There is no topic 999'],
    [{ links: [] }, 'too_small'],
    [{ text: ' ' }, 'too_small'],
    [{ text: 'x'.repeat(5001) }, 'too_big'],
    [{ topicIds: [] }, 'too_small'],
  ])('refuses %o', async (fields, message) => {
    const topic = await seedTopic();
    const request = () =>
      suggestions.suggestEvent.mutate(createSuggestion([topic.id], fields));
    const refused = await expectNoChange(() => refusal(request()));
    expect(refused.code).toBe('BAD_REQUEST');
    expect(refused.message).toContain(message);
  });
});

test('nobody else can see a suggestion before it is approved', async () => {
  const topic = await seedTopic();
  await suggestions.suggestEvent.mutate(createSuggestion([topic.id]));

  for (const visitor of ['signed out', 'user', 'edit'] as const) {
    const { timeline } = as(visitor);
    expect((await timeline.getCategory.query(topic.id)).items).toEqual([]);
  }
  const { ask } = claudeFor('edit');
  expect(await ask('search_events')).toMatchObject({ total: 0 });
  expect(await ask('list_changes')).toEqual({ changes: [] });
  expect(await ask('list_changes', { mySuggestions: true })).toEqual({
    changes: [],
  });
  expect((await as('edit').suggestions.getMine.query({})).suggestions).toEqual(
    []
  );
  const { changes } = await as('edit').history.getChanges.query({});
  expect(changes).toEqual([]);
  expect(
    await refusal(
      as('edit').history.getChange.query((await readLastChange()).id)
    )
  ).toMatchObject({ code: 'NOT_FOUND' });

  // Someone who adds the same event only learns that it was suggested
  const answer = await ask<{ likelyDuplicates: { existing: object[] }[] }>(
    'add_events',
    forClaude(topic.id)
  );
  const [entry] = (await readLastChange()).entries;
  expect(answer.likelyDuplicates[0]?.existing).toEqual([
    {
      id: entry?.id,
      isSuggestion: true,
      because: ['same link', 'similar text'],
    },
  ]);
  // Its author can read it
  const own = await claudeFor('user').ask('add_events', forClaude(topic.id));
  expect(JSON.stringify(own)).toContain('Oliver Cowdery is baptized');
});

describe('through Claude', () => {
  test('a user adds, changes and deletes only as suggestions', async () => {
    const topic = await seedTopic();
    const { id } = await seedEvent({ topicIds: [topic.id] });
    const before = await readStoredValues();
    const { ask } = claudeFor('user');

    const added = await ask('add_events', forClaude(topic.id));
    expect(added).toMatchObject({
      status: 'sent_for_review',
      url: 'https://witnesses.test/suggestions',
    });
    expect(added).not.toHaveProperty('eventIds');
    // Saying otherwise does not help
    const changed = await ask('update_events', {
      events: [{ id, version: 0, subcategory: 'Hill' }],
      reason: 'More exact',
      suggest: false,
    });
    expect(changed.status).toBe('sent_for_review');
    expect(changed).not.toHaveProperty('events');
    await suggestDeletion([id]);

    expect(await readStoredValues()).toEqual(before);
    expect(revalidated.size).toBe(0);
    expect(await readChanges()).toMatchObject([
      { status: 'PENDING', authorId: 'test-user', via: 'MCP' },
      { status: 'PENDING', clientName: 'Claude' },
      { status: 'PENDING' },
    ]);
  });

  test('passes the same checks as a change', async () => {
    const { id } = await seedEvent();
    const { refusal } = claudeFor('user');
    const update = (event: object) =>
      expectNoChange(() =>
        refusal('update_events', {
          events: [{ id, version: 0, ...event }],
          reason: 'Why',
        })
      );
    expect(await update({ version: 4 })).toContain('Someone else changed');
    expect(await update({ text: 'New' })).toContain('needs a quote');
  });

  test('a typo fix of a user needs no quote, and waits for review', async () => {
    const { id } = await seedEvent({ text: 'Joseph obtians the plates' });
    const answer = await claudeFor('user').ask('update_events', {
      events: [{ id, version: 0, text: 'Joseph obtains the plates' }],
      reason: 'A typo',
    });
    expect(answer).toMatchObject({ status: 'sent_for_review' });
    expect((await readEvent(id)).text).toBe('Joseph obtians the plates');
  });

  test('list_changes only gives a user their own suggestions', async () => {
    const { id } = await seedEvent();
    await as('edit').timeline.updateTimeline.mutate({
      id,
      version: 0,
      subcategory: 'Secret',
    });
    const changeId = await suggestUpdate([
      { id, version: 1, subcategory: 'Hill' },
    ]);
    for (const input of [{}, { mySuggestions: true }, { eventId: id }]) {
      expect(await claudeFor('user').ask('list_changes', input)).toMatchObject({
        changes: [{ id: changeId, status: 'waiting_for_review' }],
      });
    }
  });
});

describe('at most 20 suggestions of one person can wait', () => {
  const fill = (count: number) =>
    prisma.change.createMany({
      data: Array.from({ length: count }, () => ({
        status: 'PENDING' as const,
        via: 'WEBSITE' as const,
        action: 'event.create',
        summary: 'added the event “A”',
        authorId: 'test-user',
        authorName: 'Test user',
      })),
    });
  const message = `Only ${MAX_OPEN_SUGGESTIONS} suggestions of one person can wait`;

  test('on the website and through Claude', async () => {
    const topic = await seedTopic();
    await fill(MAX_OPEN_SUGGESTIONS);
    const refused = await expectNoChange(() =>
      refusal(suggestions.suggestEvent.mutate(createSuggestion([topic.id])))
    );
    expect(refused.code).toBe('CONFLICT');
    expect(refused.message).toContain(message);
    expect(
      await expectNoChange(() =>
        claudeFor('user').refusal('add_events', forClaude(topic.id))
      )
    ).toContain(message);

    // Others are not limited by it, and taking one back makes room
    await as('edit').suggestions.suggestEvent.mutate(
      createSuggestion([topic.id])
    );
    const [first] = await readChanges();
    await suggestions.withdraw.mutate(first?.id ?? '');
    await suggestions.suggestEvent.mutate(createSuggestion([topic.id]));
  });

  test('also when they are sent at the same moment', async () => {
    const topic = await seedTopic();
    await fill(MAX_OPEN_SUGGESTIONS - 1);
    const results = await Promise.allSettled(
      Array.from({ length: 4 }, () =>
        suggestions.suggestEvent.mutate(createSuggestion([topic.id]))
      )
    );
    expect(results.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(await readChanges()).toHaveLength(MAX_OPEN_SUGGESTIONS);
  });
});

describe('withdrawing', () => {
  test('takes back a suggestion once', async () => {
    const topic = await seedTopic();
    const { changeId } = await suggestions.suggestEvent.mutate(
      createSuggestion([topic.id])
    );
    await suggestions.withdraw.mutate(changeId ?? '');
    const withdrawn = await readLastChange();
    expect(withdrawn.status).toBe('WITHDRAWN');
    expect(withdrawn.closedAt).toBeInstanceOf(Date);
    expect(
      await expectNoChange(() =>
        refusal(suggestions.withdraw.mutate(changeId ?? ''))
      )
    ).toMatchObject({ code: 'NOT_FOUND' });
  });

  test('works through Claude for a user', async () => {
    const changeId = await suggestDeletion([(await seedEvent()).id]);
    await claudeFor('user').ask('withdraw_suggestion', { changeId });
    expect((await readLastChange()).status).toBe('WITHDRAWN');
  });

  test.each(['signed out', 'edit', 'admin'] as const)(
    'is refused for someone else, who is %s',
    async (visitor) => {
      const changeId = await suggestDeletion([(await seedEvent()).id]);
      expect(
        await expectNoChange(() =>
          refusal(as(visitor).suggestions.withdraw.mutate(changeId))
        )
      ).toMatchObject({
        code: visitor === 'signed out' ? 'UNAUTHORIZED' : 'NOT_FOUND',
      });
    }
  );
});

test('My suggestions shows them newest first, and only to their author', async () => {
  const topic = await seedTopic();
  await suggestions.suggestEvent.mutate(createSuggestion([topic.id]));
  const { id } = await seedEvent();
  await suggestUpdate([{ id, version: 0, subcategory: 'Hill' }]);

  const mine = await suggestions.getMine.query({});
  expect(mine.suggestions).toMatchObject([
    {
      status: 'PENDING',
      entries: [
        { rows: [{ label: 'Subcategory', before: null, after: 'Hill' }] },
      ],
    },
    { status: 'PENDING', reason: 'It is missing', reviewNote: null },
  ]);
  expect((await as('admin').suggestions.getMine.query({})).suggestions).toEqual(
    []
  );
  expect(
    await refusal(as('signed out').suggestions.getMine.query({}))
  ).toMatchObject({ code: 'UNAUTHORIZED' });
});
