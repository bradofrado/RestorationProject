import { describe, expect, test } from 'vitest';
import {
  readChanges,
  readLastChange,
  readStoredValues,
} from '../fixtures/changes';
import {
  readEvent,
  readTimeline,
  seedEvent,
  seedTopic,
} from '../fixtures/events';
import {
  createSuggestion,
  readFirstPending,
  readPending,
  source,
  suggestDeletion,
  suggestUpdate,
} from '../fixtures/suggestions';
import { as, refusal } from '../support/client';
import { claudeFor } from '../support/mcp';
import { revalidated } from '../support/revalidated';

const admin = as('admin');
const user = as('user');

const expectNoChange = async <T>(run: () => Promise<T>) => {
  const before = [await readStoredValues(), await readChanges()];
  revalidated.clear();
  const result = await run();
  expect([await readStoredValues(), await readChanges()]).toEqual(before);
  expect(revalidated.size).toBe(0);
  return result;
};

const suggestNew = async (fields?: object) => {
  const topic = await seedTopic();
  await user.suggestions.suggestEvent.mutate(
    createSuggestion([topic.id], fields)
  );
  return { topic, ...(await readFirstPending()) };
};

/** Suggests three new events at once, as Claude does */
const suggestBatch = async () => {
  const topic = await seedTopic();
  const { changeId } = await claudeFor('user').ask('add_events', {
    events: ['Moroni', 'Harris', 'Whitmer'].map((name, i) => ({
      date: `18${20 + i * 3}`,
      text: `${name} arrives`,
      topicIds: [topic.id],
      links: [{ link: `https://example.org/${name}`, quote: name }],
    })),
    reason: 'They are missing',
  });
  return { changeId: changeId as string, ...(await readFirstPending()) };
};

describe('who may review', () => {
  test.each(['signed out', 'user', 'edit'] as const)(
    'someone %s cannot see, count, approve or reject',
    async (visitor) => {
      const { suggestion, decisions } = await suggestNew();
      const { suggestions } = as(visitor);
      const changeId = suggestion.id;
      for (const request of [
        () => suggestions.getPending.query({}),
        () => suggestions.countPending.query(),
        () => suggestions.approve.mutate({ changeId, events: decisions }),
        () => suggestions.reject.mutate({ changeId, note: 'No' }),
      ]) {
        expect(await expectNoChange(() => refusal(request()))).toMatchObject({
          code: 'UNAUTHORIZED',
        });
      }
    }
  );

  test('an admin can approve their own suggestion', async () => {
    const topic = await seedTopic();
    await admin.suggestions.suggestEvent.mutate(createSuggestion([topic.id]));
    const { suggestion, decisions } = await readFirstPending();
    await admin.suggestions.approve.mutate({
      changeId: suggestion.id,
      events: decisions,
    });
    expect((await readTimeline()).events).toHaveLength(1);
  });
});

test('the review shows everything that an admin needs', async () => {
  const similar = await seedEvent({
    text: 'Oliver Cowdery is baptized',
    date: new Date('1829-05-16T12:00:00Z'),
  });
  const { suggestion } = await suggestNew({
    links: [
      { link: source, note: 'Page 4', quote: 'I was baptized' },
      { link: 'https://www.example.com/other' },
    ],
  });
  expect(await admin.suggestions.countPending.query()).toBe(1);
  expect(suggestion).toMatchObject({
    authorName: 'Test user',
    via: 'WEBSITE',
    reason: 'It is missing',
    events: [
      {
        kind: 'create',
        version: null,
        isGone: false,
        links: [
          {
            link: source,
            note: 'Page 4',
            quotes: ['I was baptized'],
            isNew: true,
            isNewSite: true,
          },
          // An event already links to this website
          { quotes: [], isNewSite: false },
        ],
        duplicates: [
          { id: similar.id, isSuggestion: false, because: ['similar text'] },
        ],
      },
    ],
  });
  expect(suggestion.events[0]?.rows).toContainEqual({
    field: null,
    label: 'Date',
    before: null,
    now: null,
    after: 'May 15, 1829',
    isConflict: false,
  });
  // The account's email is not needed
  expect(JSON.stringify(suggestion)).not.toContain('user@example.com');
});

test('the review shows which events the contributor compared', async () => {
  const topic = await seedTopic();
  const { id } = await seedEvent({ text: 'Moroni appears', links: '[]' });
  await claudeFor('user').ask('add_events', {
    events: [
      {
        date: '1827-09-22',
        text: 'Moroni appears',
        topicIds: [topic.id],
        links: [{ link: source, quote: 'He appeared' }],
      },
    ],
    reason: 'Another time',
    notDuplicatesOf: [id],
  });
  const { suggestion } = await readFirstPending();
  expect(suggestion.events[0]?.duplicates).toMatchObject([
    { id, isSaidDifferent: true },
  ]);
});

describe('approving', () => {
  test('adds the event, which readers then see', async () => {
    const { topic, suggestion, decisions } = await suggestNew();
    await admin.suggestions.approve.mutate({
      changeId: suggestion.id,
      events: decisions,
      note: 'Thank you',
    });

    const { items } = await as('signed out').timeline.getCategory.query(
      topic.id
    );
    expect(items).toMatchObject([
      {
        text: 'Oliver Cowdery is baptized',
        date: '1829-05-15',
        links: [{ link: source, note: 'Page 4' }],
      },
    ]);
    expect(revalidated).toContain('/timeline');
    const change = await readLastChange();
    expect(change).toMatchObject({
      id: suggestion.id,
      status: 'APPLIED',
      authorId: 'test-user',
      reviewerId: 'test-admin',
      reviewNote: 'Thank you',
      entries: [
        { op: 'create', entityId: String(items[0]?.id), submitted: null },
      ],
    });
    expect(change.appliedAt).toBeInstanceOf(Date);
    expect(change.closedAt).toBeInstanceOf(Date);
    // The approval is not a change of its own
    expect(await readChanges()).toHaveLength(1);

    // The contributor sees the result in both places
    expect(
      (await user.suggestions.getMine.query({})).suggestions
    ).toMatchObject([
      { status: 'APPLIED', reviewNote: 'Thank you', wasEdited: false },
    ]);
    expect(await claudeFor('user').ask('list_changes')).toMatchObject({
      changes: [{ status: 'applied', reviewNote: 'Thank you' }],
    });
    const { changes } = await admin.history.getChanges.query({});
    expect(changes).toMatchObject([
      { authorName: 'Test user', approvedBy: 'Test admin' },
    ]);
    expect(changes[0]?.createdAt).toEqual(change.appliedAt);
  });

  test('works once, also when two admins do it at the same moment', async () => {
    const { suggestion, decisions } = await suggestNew();
    const approve = () =>
      admin.suggestions.approve.mutate({
        changeId: suggestion.id,
        events: decisions,
      });
    const results = await Promise.allSettled([approve(), approve()]);
    expect(results.map(({ status }) => status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ]);
    expect((await readTimeline()).events).toHaveLength(1);

    const conflict = {
      code: 'CONFLICT',
      message: 'This suggestion was already approved',
    };
    expect(await expectNoChange(() => refusal(approve()))).toEqual(conflict);
    expect(
      await expectNoChange(() =>
        refusal(
          admin.suggestions.reject.mutate({
            changeId: suggestion.id,
            note: 'No',
          })
        )
      )
    ).toEqual(conflict);
    expect(
      await expectNoChange(() =>
        refusal(user.suggestions.withdraw.mutate(suggestion.id))
      )
    ).toMatchObject({ code: 'NOT_FOUND' });
  });

  test('keeps what the contributor sent when the admin edits it', async () => {
    const { suggestion, decisions } = await suggestNew();
    const fields = { text: 'Oliver is baptized', date: '1829-05' };
    await admin.suggestions.approve.mutate({
      changeId: suggestion.id,
      events: decisions.map((x) => ({ ...x, fields })),
    });
    expect((await readTimeline()).events).toMatchObject([
      { text: fields.text, type: 'ESTIMATE_MONTH' },
    ]);
    expect(await readLastChange()).toMatchObject({
      summary: 'added the event “Oliver is baptized”',
      entries: [
        {
          after: { text: 'Oliver is baptized' },
          submitted: { text: 'Oliver Cowdery is baptized', type: 'EXACT' },
          evidence: { quotes: [{ quote: 'I was baptized' }] },
        },
      ],
    });
    expect(
      (await user.suggestions.getMine.query({})).suggestions
    ).toMatchObject([{ wasEdited: true }]);
  });

  test.each([
    [{ date: '1829-02-30' }, 'is not a date'],
    [{ links: [{ link: 'ftp://example.com' }] }, 'must start with https://'],
    [{ links: [] }, 'needs a link'],
    [{ topicIds: [999] }, 'There is no topic 999'],
  ])('refuses the edit %o', async (fields, message) => {
    const { suggestion, decisions } = await suggestNew();
    const refused = await expectNoChange(() =>
      refusal(
        admin.suggestions.approve.mutate({
          changeId: suggestion.id,
          events: decisions.map((x) => ({ ...x, fields })),
        })
      )
    );
    expect(refused.message).toContain(message);
  });

  test('some events leaves the others waiting, by the same author', async () => {
    const { changeId, suggestion, decisions } = await suggestBatch();
    const [first, second, third] = decisions;
    if (!first || !second || !third) throw new Error('Expected three events');
    await admin.suggestions.approve.mutate({ changeId, events: [second] });

    expect((await readTimeline()).events).toMatchObject([
      { text: 'Harris arrives' },
    ]);
    const [waiting] = await readPending();
    expect(waiting).toMatchObject({
      summary: 'added 2 events',
      authorName: 'Test user',
      via: 'MCP',
      clientName: 'Claude',
      reason: 'They are missing',
      createdAt: suggestion.createdAt,
      events: [
        { id: first.entryId, title: 'Moroni arrives' },
        { id: third.entryId, title: 'Whitmer arrives' },
      ],
    });
    const applied = (await readChanges()).find(({ id }) => id === changeId);
    expect(applied).toMatchObject({
      status: 'APPLIED',
      summary: 'added the event “Harris arrives”',
      entries: [{ id: second.entryId }],
    });

    // The rest is a suggestion like any other
    expect(waiting?.id).not.toBe(changeId);
    await user.suggestions.withdraw.mutate(waiting?.id ?? '');
    expect(await readPending()).toEqual([]);
  });

  test('a batch works completely or not at all', async () => {
    const { changeId, decisions } = await suggestBatch();
    const events = decisions.map((x, i) =>
      i === 2 ? { ...x, fields: { topicIds: [999] } } : x
    );
    expect(
      await expectNoChange(() =>
        refusal(admin.suggestions.approve.mutate({ changeId, events }))
      )
    ).toEqual({
      code: 'BAD_REQUEST',
      message: 'Event 3: There is no topic 999',
    });
    const wrong = [{ entryId: 'other', version: null }];
    expect(
      await expectNoChange(() =>
        refusal(admin.suggestions.approve.mutate({ changeId, events: wrong }))
      )
    ).toMatchObject({ code: 'NOT_FOUND' });
    expect(
      await expectNoChange(() =>
        refusal(
          admin.suggestions.approve.mutate({ changeId: 'none', events: wrong })
        )
      )
    ).toEqual({ code: 'NOT_FOUND', message: 'This suggestion does not exist' });
  });

  test('deletes an event, and can be undone', async () => {
    const { id } = await seedEvent();
    const before = await readStoredValues();
    await suggestDeletion([id]);
    const { suggestion, decisions } = await readFirstPending();
    expect(suggestion.events[0]).toMatchObject({ kind: 'delete', eventId: id });
    await admin.suggestions.approve.mutate({
      changeId: suggestion.id,
      events: decisions,
    });
    expect((await readEvent(id)).isDeleted).toBe(true);
    await admin.history.undoChange.mutate(suggestion.id);
    expect(await readStoredValues()).toEqual(before);
  });
});

describe('when the event changed since the suggestion was sent', () => {
  /** Suggests a text and subcategory, and then an editor changes the event */
  const prepare = async (change: object) => {
    const { id } = await seedEvent({ text: 'Old', subcategory: 'Old' });
    await claudeFor('user').ask('update_events', {
      events: [
        {
          id,
          version: 0,
          text: 'Suggested',
          subcategory: 'Suggested',
          quotes: [{ link: 'https://example.com/plates', quote: 'A passage' }],
        },
      ],
      reason: 'More exact',
    });
    await as('edit').timeline.updateTimeline.mutate({
      id,
      version: 0,
      ...change,
    });
    const { suggestion, decisions } = await readFirstPending();
    const [decision] = decisions;
    if (!decision) throw new Error('Expected an event');
    const approve = (extra: object = {}) =>
      admin.suggestions.approve.mutate({
        changeId: suggestion.id,
        events: [{ ...decision, ...extra }],
      });
    return { id, suggestion, approve };
  };

  test('another field is left alone, also by an undo', async () => {
    const { id, suggestion, approve } = await prepare({ date: '1828' });
    expect(suggestion.events[0]?.rows).toMatchObject([
      { field: 'text', isConflict: false },
      { field: 'subcategory', isConflict: false },
    ]);
    await approve();
    expect(await readEvent(id)).toMatchObject({
      text: 'Suggested',
      subcategory: 'Suggested',
      type: 'ESTIMATE_YEAR',
      version: 2,
    });
    // What changed before the approval does not stop the undo
    await admin.history.undoChange.mutate(suggestion.id);
    expect(await readEvent(id)).toMatchObject({
      text: 'Old',
      subcategory: 'Old',
      type: 'ESTIMATE_YEAR',
    });
  });

  test('the admin sees all three versions and has to choose', async () => {
    const { id, suggestion, approve } = await prepare({ text: 'Newer' });
    expect(suggestion.events[0]?.rows).toEqual([
      {
        field: 'text',
        label: 'Text',
        before: 'Old',
        now: 'Newer',
        after: 'Suggested',
        isConflict: true,
      },
      expect.objectContaining({ field: 'subcategory', isConflict: false }),
    ]);
    expect(await expectNoChange(() => refusal(approve()))).toEqual({
      code: 'CONFLICT',
      message:
        '“Text” was changed since this was sent. Choose which one to keep',
    });

    await approve({ choices: { text: 'current' } });
    expect(await readEvent(id)).toMatchObject({
      text: 'Newer',
      subcategory: 'Suggested',
    });
    expect((await readLastChange()).entries).toHaveLength(1);
    const approved = (await readChanges()).find(
      ({ id }) => id === suggestion.id
    );
    expect(approved?.entries[0]).toMatchObject({
      before: { text: 'Newer', subcategory: 'Old' },
      after: { text: 'Newer', subcategory: 'Suggested' },
      submitted: { text: 'Suggested' },
    });
  });

  test.each([
    [{ choices: { text: 'suggested' } }, 'Suggested'],
    [{ fields: { text: 'Typed' } }, 'Typed'],
  ])('the choice %o is used', async (decision, text) => {
    const { id, approve } = await prepare({ text: 'Newer' });
    await approve(decision);
    expect(await readEvent(id)).toMatchObject({
      text,
      subcategory: 'Suggested',
    });
  });

  test('the same change needs no choice', async () => {
    const { suggestion } = await prepare({ text: 'Suggested' });
    expect(suggestion.events[0]?.rows[0]).toMatchObject({ isConflict: false });
  });

  test('is refused when nothing is left to change', async () => {
    const { approve } = await prepare({
      text: 'Suggested',
      subcategory: 'Suggested',
    });
    const refused = await expectNoChange(() => refusal(approve()));
    expect(refused.message).toContain('would change nothing');
  });

  test('is refused when it changed while the admin looked', async () => {
    const { id, approve } = await prepare({ text: 'Newer' });
    await as('edit').timeline.updateTimeline.mutate({
      id,
      version: 1,
      text: 'Newest',
    });
    const refused = await expectNoChange(() =>
      refusal(approve({ choices: { text: 'suggested' } }))
    );
    expect(refused).toMatchObject({ code: 'CONFLICT' });
    expect(refused.message).toContain('while you were reviewing it');
  });

  test('is refused when the event was deleted', async () => {
    const { id } = await seedEvent();
    await suggestUpdate([{ id, version: 0, subcategory: 'Hill' }]);
    await as('edit').timeline.deleteTimeline.mutate(id);
    const { suggestion, decisions } = await readFirstPending();
    expect(suggestion.events[0]?.isGone).toBe(true);
    const refused = await expectNoChange(() =>
      refusal(
        admin.suggestions.approve.mutate({
          changeId: suggestion.id,
          events: decisions,
        })
      )
    );
    expect(refused.message).toContain('was deleted since');
  });
});

describe('rejecting', () => {
  test('closes the suggestion with a note, and changes no event', async () => {
    const { suggestion, decisions } = await suggestNew();
    const before = await readStoredValues();
    await admin.suggestions.reject.mutate({
      changeId: suggestion.id,
      note: 'The source says otherwise',
    });
    expect(await readStoredValues()).toEqual(before);
    expect(revalidated.size).toBe(0);
    const rejected = await readLastChange();
    expect(rejected).toMatchObject({
      status: 'REJECTED',
      reviewerId: 'test-admin',
      appliedAt: null,
    });
    expect(rejected.closedAt).toBeInstanceOf(Date);
    expect(
      (await user.suggestions.getMine.query({})).suggestions
    ).toMatchObject([
      { status: 'REJECTED', reviewNote: 'The source says otherwise' },
    ]);
    expect(await claudeFor('user').ask('list_changes')).toMatchObject({
      changes: [
        { status: 'rejected', reviewNote: 'The source says otherwise' },
      ],
    });
    expect(
      await expectNoChange(() =>
        refusal(
          admin.suggestions.approve.mutate({
            changeId: suggestion.id,
            events: decisions,
          })
        )
      )
    ).toEqual({
      code: 'CONFLICT',
      message: 'This suggestion was already rejected',
    });
  });

  test('needs a note', async () => {
    const { suggestion } = await suggestNew();
    expect(
      await expectNoChange(() =>
        refusal(
          admin.suggestions.reject.mutate({
            changeId: suggestion.id,
            note: ' ',
          })
        )
      )
    ).toMatchObject({ code: 'BAD_REQUEST' });
  });
});
