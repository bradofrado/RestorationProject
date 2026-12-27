import { describe, expect, test } from 'vitest';
import { prisma } from '~/server/db';
import {
  readChanges,
  readLastChange,
  readStoredValues,
} from '../fixtures/changes';
import { seedEssay } from '../fixtures/essays';
import {
  midnightInUtah,
  readEvent,
  readTimeline,
  seedEvent,
  seedTopic,
} from '../fixtures/events';
import { claudeFor } from '../support/mcp';
import { revalidated } from '../support/revalidated';

const { ask, refusal } = claudeFor('admin');

const link = 'https://example.com/history/1';
const quote = 'they both went into the water';
const reason = 'It was missing';
const createEvent = (topicIds: number[], fields: object = {}) => ({
  date: '1829-05-15',
  text: 'Joseph Smith and Oliver Cowdery baptize each other',
  topicIds,
  links: [{ link, quote, note: 'Page 17' }],
  ...fields,
});

/** Twelve events that are nothing like each other */
const createTwelve = (topicIds: number[]) =>
  Array.from({ length: 12 }, (_, i) =>
    createEvent(topicIds, {
      date: `${1810 + i * 3}`,
      text: `Something ${i}`,
      links: [{ link: `https://example.com/${i}`, quote: `Passage ${i}` }],
    })
  );

/** Runs something that has to change nothing */
const expectNoChange = async <T>(run: () => Promise<T>) => {
  const before = [await readTimeline(), await readChanges()];
  revalidated.clear();
  const result = await run();
  expect([await readTimeline(), await readChanges()]).toEqual(before);
  expect(revalidated.size).toBe(0);
  return result;
};

describe('add_events', () => {
  test('adds an event, and keeps the quote for reviewers', async () => {
    const topic = await seedTopic();
    await seedEssay({ isPublished: true });
    const answer = await ask<{ changeId: string; eventIds: number[] }>(
      'add_events',
      { events: [createEvent([topic.id])], reason }
    );

    const change = await readLastChange();
    expect(answer).toMatchObject({
      status: 'applied',
      changeId: change.id,
      url: `https://witnesses.test/edit/history?id=${change.id}`,
    });
    expect(await readEvent(answer.eventIds[0] ?? 0)).toMatchObject({
      date: new Date('1829-05-15T12:00:00Z'),
      endDate: null,
      type: 'EXACT',
      text: 'Joseph Smith and Oliver Cowdery baptize each other',
      links: JSON.stringify([{ link, note: 'Page 17' }]),
      topicIds: [topic.id],
    });
    expect(change).toMatchObject({
      status: 'APPLIED',
      via: 'MCP',
      clientName: 'Claude',
      action: 'event.create',
      reason,
      authorId: 'test-admin',
      entries: [{ op: 'create', evidence: { quotes: [{ link, quote }] } }],
    });
    expect(Array.from(revalidated)).toEqual(
      expect.arrayContaining(['/', '/timeline', '/sources', '/map'])
    );
  });

  test('12 events make one change, and one undo', async () => {
    const topic = await seedTopic();
    const before = await readStoredValues();
    const { changeId } = await ask('add_events', {
      events: createTwelve([topic.id]),
      reason,
    });
    expect(await readChanges()).toHaveLength(1);
    const change = await readLastChange();
    expect(change.summary).toBe('added 12 events');
    expect(change.entries).toHaveLength(12);

    await ask('undo_change', { changeId, confirm: true });
    expect(await readChanges()).toHaveLength(2);
    const { events } = await readTimeline();
    expect(events).toHaveLength(12);
    expect(events.every(({ isDeleted }) => isDeleted)).toBe(true);
    expect((await readStoredValues()).topics).toEqual(before.topics);
  });

  test('takes 50 events, and not 51', async () => {
    const topic = await seedTopic();
    const events = Array.from({ length: 51 }, (_, i) =>
      createEvent([topic.id], {
        date: null,
        text: `word${i} other${i}`,
        links: [{ link: `https://example.com/${i}`, quote }],
      })
    );
    await expectNoChange(() => refusal('add_events', { events, reason }));
    await ask('add_events', { events: events.slice(1), reason });
    expect((await readTimeline()).events).toHaveLength(50);
  });

  test.each([
    ['has no links', { links: [] }, /events\.1\.links.*needs a link/],
    ['has no quote', { links: [{ link }] }, /events\.1\.links\.0\.quote/],
    [
      'has an empty quote',
      { links: [{ link, quote: '  ' }] },
      /events\.1\.links\.0\.quote/,
    ],
    [
      'has a link that is not a web address',
      { links: [{ link: 'javascript:alert(1)', quote }] },
      /events\.1\.links\.0\.link/,
    ],
    ['has a wrong date', { date: '1829-02-30' }, /events\.1\.date/],
    [
      'ends before it starts',
      { endDate: '1829-05-01' },
      /^events\.1\.endDate: The end date cannot be before the date$/,
    ],
    [
      'has a topic that does not exist',
      { topicIds: [999] },
      /^events\.1\.topicIds: There is no topic 999$/,
    ],
    ['has no topic', { topicIds: [] }, /events\.1\.topicIds/],
    ['has an unknown field', { title: 'A' }, /title/],
  ])('adds nothing when one event %s', async (_, fields, message) => {
    const topic = await seedTopic();
    const other = createEvent([topic.id], {
      date: '1805-12-23',
      text: 'Joseph Smith is born in Vermont',
      links: [{ link: 'https://example.com/birth', quote: 'I was born' }],
    });
    const events = [other, createEvent([topic.id], fields)];
    expect(
      await expectNoChange(() => refusal('add_events', { events, reason }))
    ).toMatch(message);
  });

  test('refuses a deleted topic, which Claude cannot see', async () => {
    const topic = await seedTopic({ isDeleted: true });
    expect(
      await refusal('add_events', { events: [createEvent([topic.id])], reason })
    ).toBe(`events.0.topicIds: There is no topic ${topic.id}`);
  });

  test('needs a reason', async () => {
    const topic = await seedTopic();
    expect(
      await expectNoChange(() =>
        refusal('add_events', { events: [createEvent([topic.id])] })
      )
    ).toContain('reason');
  });
});

describe('likely duplicates', () => {
  interface Duplicates {
    status: string;
    likelyDuplicates: {
      item: string;
      existing: { id: number | string; because: string[] }[];
    }[];
  }

  test('are returned instead of added, until they are listed', async () => {
    const topic = await seedTopic();
    const sameLink = await seedEvent({
      date: midnightInUtah('1829-12-01'),
      text: 'Something else',
      links: JSON.stringify([{ link: 'http://www.example.com/history/1/' }]),
    });
    const sameText = await seedEvent({
      date: midnightInUtah('1829-06-01'),
      text: 'Joseph and Oliver Cowdery are baptized',
    });
    // Too far away in time, deleted, and different
    await seedEvent({
      date: midnightInUtah('1835-01-01'),
      links: JSON.stringify([{ link }]),
    });
    await seedEvent({ links: JSON.stringify([{ link }]), isDeleted: true });
    await seedEvent({ date: midnightInUtah('1829-05-15') });

    const call = { events: [createEvent([topic.id])], reason };
    const answer = await expectNoChange(() =>
      ask<Duplicates>('add_events', call)
    );
    expect(answer.status).toBe('nothing_added');
    expect(answer.likelyDuplicates).toHaveLength(1);
    expect(answer.likelyDuplicates[0]).toMatchObject({
      item: 'events.0',
      existing: [
        { id: sameText.id, because: ['similar text'] },
        { id: sameLink.id, because: ['same link'] },
      ],
      notShown: 0,
    });

    const some = await expectNoChange(() =>
      ask<Duplicates>('add_events', { ...call, notDuplicatesOf: [sameText.id] })
    );
    expect(some.likelyDuplicates[0]?.existing).toMatchObject([
      { id: sameLink.id },
    ]);

    const notDuplicatesOf = [sameText.id, sameLink.id];
    await ask('add_events', { ...call, notDuplicatesOf });
    // Reviewers see what the person decided
    expect(await readLastChange()).toMatchObject({
      entries: [{ evidence: { quotes: [{ link, quote }], notDuplicatesOf } }],
    });
  });

  test('can also be waiting for review', async () => {
    const topic = await seedTopic();
    const call = { events: [createEvent([topic.id])], reason };
    await ask('add_events', { ...call, suggest: true });
    const answer = await expectNoChange(() =>
      ask<Duplicates>('add_events', call)
    );
    const [entry] = (await readLastChange()).entries;
    expect(answer.likelyDuplicates[0]?.existing).toMatchObject([
      { id: entry?.id, isSuggestion: true },
    ]);
    const added = await ask('add_events', {
      ...call,
      notDuplicatesOf: [entry?.id],
    });
    expect(added.status).toBe('applied');
  });
});

describe('update_events', () => {
  test('changes only the given fields', async () => {
    const [from, to] = [await seedTopic(), await seedTopic({ name: 'Plates' })];
    const { id } = await seedEvent({ topicIds: [from.id], x: 0.5, y: 0.5 });
    const before = await readEvent(id);
    const answer = await ask('update_events', {
      events: [
        { id, version: 0, topicIds: [to.id], subcategory: 'Hill Cumorah' },
      ],
      reason,
    });
    expect(answer).toMatchObject({
      status: 'applied',
      events: [{ id, version: 1 }],
    });
    expect(await readEvent(id)).toEqual({
      ...before,
      topicIds: [to.id],
      subcategory: 'Hill Cumorah',
      version: 1,
    });
    expect(revalidated).toContain('/timeline');
  });

  test('keeps the deleted topics, which Claude cannot see', async () => {
    const [hidden, topic] = [
      await seedTopic({ isDeleted: true }),
      await seedTopic({ name: 'Plates' }),
    ];
    const { id } = await seedEvent({ topicIds: [hidden.id] });
    await ask('update_events', {
      events: [{ id, version: 0, topicIds: [topic.id] }],
      reason,
    });
    expect((await readEvent(id)).topicIds).toEqual([hidden.id, topic.id]);
  });

  const oldLink = 'https://example.com/plates';
  test.each([
    ['a new text', { text: 'Joseph receives the plates' }, 'events.0.quotes'],
    ['a new date', { date: '1827-09' }, 'events.0.quotes'],
    [
      'a new link',
      { links: [{ link: oldLink }, { link }] },
      'events.0.links.1',
    ],
  ])('%s needs a quote', async (_, fields, path) => {
    const { id } = await seedEvent();
    const update = (quotes?: object[]) => ({
      events: [{ id, version: 0, ...fields, quotes }],
      reason,
    });
    expect(
      await expectNoChange(() => refusal('update_events', update()))
    ).toMatch(new RegExp(`^${path}: .*needs a quote`));

    const quotes = [{ link: 'links' in fields ? link : oldLink, quote }];
    await ask('update_events', update(quotes));
    expect(await readLastChange()).toMatchObject({
      entries: [{ evidence: { quotes } }],
    });
  });

  test('fixing a typo needs no quote', async () => {
    const { id } = await seedEvent({ text: 'Joseph obtians teh plates' });
    const text = 'Joseph obtains the plates.';
    const answer = await ask('update_events', {
      events: [{ id, version: 0, text }],
      reason: 'Typos',
    });
    expect(answer.status).toBe('applied');
    expect((await readEvent(id)).text).toBe(text);
    expect(revalidated).toContain('/timeline');
  });

  test.each([
    ['another date', { date: '1827-09' }],
    ['another number', { text: 'Joseph obtains the plates in 1828' }],
    ['another word', { text: 'Joseph obtains two plates in 1827' }],
    ['another link', { links: [{ link }] }],
  ])('a typo fix with %s needs a quote', async (_, fields) => {
    const { id } = await seedEvent({
      text: 'Joseph obtians the plates in 1827',
    });
    const event = {
      id,
      version: 0,
      text: 'Joseph obtains the plates in 1827',
      ...fields,
    };
    expect(
      await expectNoChange(() =>
        refusal('update_events', { events: [event], reason })
      )
    ).toContain('needs a quote');
  });

  test('the quote has to be from a link of the event', async () => {
    const { id } = await seedEvent();
    const event = { id, version: 0, text: 'A', quotes: [{ link, quote }] };
    expect(
      await expectNoChange(() =>
        refusal('update_events', { events: [event], reason })
      )
    ).toContain('events.0.quotes.0.link: The quote is from');
  });

  test('changes nothing when one event changed since, or is gone', async () => {
    const ids = [
      (await seedEvent()).id,
      (await seedEvent({ version: 3 })).id,
      (await seedEvent({ isDeleted: true })).id,
    ];
    const update = (...events: { id?: number; version: number }[]) =>
      expectNoChange(() =>
        refusal('update_events', {
          events: events.map((x) => ({ ...x, subcategory: 'New' })),
          reason,
        })
      );
    const first = { id: ids[0], version: 0 };
    expect(await update(first, { id: ids[1], version: 2 })).toBe(
      'events.1: Someone else changed this event. Its version is now 3. Read it again before you change it'
    );
    expect(await update(first, { id: ids[2], version: 0 })).toBe(
      'events.1: This event does not exist or was deleted'
    );
    expect(await update(first, first)).toBe(
      'events.1: This event is in the list twice'
    );
  });

  test('says when nothing changed', async () => {
    const { id } = await seedEvent({ subcategory: 'Hill' });
    expect(
      await ask('update_events', {
        events: [{ id, version: 0, subcategory: 'Hill' }],
        reason,
      })
    ).toMatchObject({ status: 'nothing_changed' });
    expect(await readChanges()).toEqual([]);
  });
});

describe('delete_events', () => {
  test('hides the events as one change', async () => {
    const ids = [(await seedEvent()).id, (await seedEvent()).id];
    const answer = await ask('delete_events', { ids, reason });
    expect(answer.status).toBe('applied');
    const { events } = await readTimeline();
    expect(events.map(({ isDeleted }) => isDeleted)).toEqual([true, true]);
    expect(await readLastChange()).toMatchObject({
      summary: 'deleted 2 events',
      reason,
    });
  });

  test('deletes nothing when one is already gone', async () => {
    const ids = [
      (await seedEvent()).id,
      (await seedEvent({ isDeleted: true })).id,
    ];
    expect(
      await expectNoChange(() => refusal('delete_events', { ids, reason }))
    ).toBe('ids.1: This event does not exist or was deleted');
  });
});

test('suggestions change nothing, and hold what they would store', async () => {
  const topic = await seedTopic();
  const { id } = await seedEvent({ topicIds: [topic.id] });
  const before = await readStoredValues();
  revalidated.clear();

  const answers = [
    await ask('add_events', {
      events: [createEvent([topic.id])],
      reason,
      suggest: true,
    }),
    await ask('update_events', {
      events: [{ id, version: 0, subcategory: 'Hill' }],
      reason,
      suggest: true,
    }),
    await ask('delete_events', { ids: [id], reason, suggest: true }),
  ];
  expect(await readStoredValues()).toEqual(before);
  expect((await readEvent(id)).version).toBe(0);
  expect(revalidated.size).toBe(0);
  for (const answer of answers) {
    expect(answer.status).toBe('sent_for_review');
    expect(answer.url).toBe('https://witnesses.test/suggestions');
    expect(answer).not.toHaveProperty('eventIds');
  }
  expect(await readChanges()).toMatchObject([
    {
      id: answers[0]?.changeId,
      status: 'PENDING',
      appliedAt: null,
      reason,
      entries: [
        {
          op: 'create',
          entityId: null,
          before: null,
          after: { date: '1829-05-15T12:00:00.000Z', topicIds: [topic.id] },
          evidence: { quotes: [{ link, quote }] },
        },
      ],
    },
    {
      status: 'PENDING',
      entries: [
        {
          op: 'update',
          entityId: String(id),
          before: { subcategory: null },
          after: { subcategory: 'Hill' },
        },
      ],
    },
    {
      status: 'PENDING',
      entries: [{ op: 'delete', after: { isDeleted: true } }],
    },
  ]);

  // It passes the same checks
  expect(
    await expectNoChange(() =>
      refusal('delete_events', { ids: [999], reason, suggest: true })
    )
  ).toBe('ids.0: This event does not exist or was deleted');
});

describe('reading', () => {
  const seed = async () => {
    const [plates, church] = [
      await seedTopic({ name: 'Plates' }),
      await seedTopic({ name: 'Church' }),
    ];
    const add = (day: string, text: string, data: object = {}) =>
      seedEvent({ date: midnightInUtah(day), text, ...data });
    const events = {
      plates: await add('1827-09-22', 'Joseph obtains the plates', {
        topicIds: [plates.id],
        subcategory: 'Hill',
      }),
      year: await add('1830-01-01', 'Something that year', {
        type: 'ESTIMATE_YEAR',
        topicIds: [church.id],
      }),
      church: await add('1830-04-06', 'The church is organized', {
        topicIds: [church.id, plates.id],
        links: JSON.stringify([{ link, note: 'Whitmer farm' }]),
      }),
      undated: await seedEvent({ date: null, text: 'Nobody knows when' }),
    };
    await add('1830-04-06', 'Deleted church', { isDeleted: true });
    return { plates, church, events };
  };
  type Seeded = Awaited<ReturnType<typeof seed>>;
  type Name = keyof Seeded['events'];

  test.each<[string, (x: Seeded) => object, Name[]]>([
    ['nothing', () => ({}), ['plates', 'year', 'church', 'undated']],
    ['words in any order', () => ({ words: 'PLATES obtains' }), ['plates']],
    ['a word in a note', () => ({ words: 'whitmer' }), ['church']],
    ['a topic', (x) => ({ topicId: x.church.id }), ['year', 'church']],
    ['a subcategory', () => ({ subcategory: 'hill' }), ['plates']],
    ['a first month', () => ({ from: '1830-04' }), ['year', 'church']],
    ['a last year', () => ({ to: '1829' }), ['plates']],
    ['a day', () => ({ from: '1827-09-22', to: '1827-09-22' }), ['plates']],
    ['a link', () => ({ link: 'http://example.com/history/' }), ['church']],
  ])('finds events by %s', async (_, getInput, expected) => {
    const seeded = await seed();
    const { events, total } = await ask<{
      events: { id: number }[];
      total: number;
    }>('search_events', getInput(seeded));
    expect(events.map(({ id }) => id)).toEqual(
      expected.map((name) => seeded.events[name].id)
    );
    expect(total).toBe(expected.length);
  });

  test('returns pages of at most 50', async () => {
    const { events } = await seed();
    expect(await ask('search_events', { limit: 3 })).toMatchObject({
      total: 4,
      nextOffset: 3,
    });
    const last = await ask('search_events', { limit: 3, offset: 3 });
    expect(last).toMatchObject({ events: [{ id: events.undated.id }] });
    expect(last).not.toHaveProperty('nextOffset');
    expect(await refusal('search_events', { limit: 51 })).toContain('limit');
  });

  test('reads events with their version', async () => {
    const { church, plates, events } = await seed();
    await prisma.timelineItem.update({
      where: { id: events.church.id },
      data: { version: 4 },
    });
    expect(await ask('get_events', { ids: [events.church.id, 999] })).toEqual({
      events: [
        {
          id: events.church.id,
          version: 4,
          date: '1830-04-06',
          endDate: null,
          text: 'The church is organized',
          subcategory: null,
          topics: expect.arrayContaining([
            { id: church.id, name: 'Church' },
            { id: plates.id, name: 'Plates' },
          ]) as unknown,
          links: [{ link, note: 'Whitmer farm' }],
        },
      ],
      notFound: [999],
    });
  });

  test('lists topics with their subcategories', async () => {
    const { church, plates } = await seed();
    await seedTopic({ name: 'Deleted', isDeleted: true });
    expect(await ask('list_topics')).toEqual({
      topics: [
        { id: church.id, name: 'Church', eventCount: 2, subcategories: [] },
        {
          id: plates.id,
          name: 'Plates',
          eventCount: 2,
          subcategories: [{ name: 'Hill', eventCount: 1 }],
        },
      ],
    });
  });
});
