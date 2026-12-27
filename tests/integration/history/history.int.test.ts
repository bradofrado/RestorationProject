import { describe, expect, test } from 'vitest';
import { prisma } from '~/server/db';
import { editAsClaude, readChanges, readLastChange } from '../fixtures/changes';
import { createDocument, readEssays, seedEssay } from '../fixtures/essays';
import { seedEvent, seedTopic } from '../fixtures/events';
import { as, refusal } from '../support/client';
import { EDITORS, NOT_EDITORS } from '../support/refused';
import { revalidated } from '../support/revalidated';

const { timeline, page, history } = as('edit');

const seedHistory = async () => {
  const event = await seedEvent();
  const topic = await seedTopic();
  const essay = await seedEssay();
  await timeline.updateTimeline.mutate({
    id: event.id,
    version: 0,
    text: 'Changed',
    topicIds: [topic.id],
  });
  await as('admin').timeline.updateCategory.mutate({
    id: topic.id,
    version: 0,
    name: 'Witnesses',
  });
  await editAsClaude(essay.id, 0, 'By Claude');
  return { event, topic, essay };
};

const eventSummary = 'changed the event “Changed”';
const topicSummary = 'changed the topic “Witnesses”';
const draftSummary = 'edited the draft of the essay “Seer stones”';

describe.each(EDITORS)('the role %s', (role) => {
  const { history } = as(role);

  test('sees every change, newest first, without its copies', async () => {
    await seedHistory();
    const { changes, nextCursor } = await history.getChanges.query({});
    expect(nextCursor).toBeUndefined();
    expect(changes).toMatchObject([
      { summary: draftSummary, via: 'MCP', clientName: 'Claude' },
      { summary: topicSummary, authorName: 'Test admin', via: 'WEBSITE' },
      { summary: eventSummary, authorName: 'Test edit', isUndone: false },
    ]);
    expect(changes[0]).not.toHaveProperty('entries');
    expect(await history.getAuthors.query()).toEqual([
      { id: 'test-admin', name: 'Test admin' },
      { id: 'test-edit', name: 'Test edit' },
    ]);
  });

  test('restores a version of an essay to the draft only', async () => {
    const { id: pageId } = await seedEssay({
      published: createDocument('Old'),
    });
    await page.publishEssay.mutate({ pageId, revision: 0 });
    const { entries } = await readLastChange();
    revalidated.clear();
    expect(
      await history.restoreEssayVersion.mutate({
        entryId: entries[0]!.id,
        side: 'before',
      })
    ).toEqual({ pageId });

    expect(await readEssays()).toMatchObject([
      {
        document: {
          draft: createDocument('Old'),
          published: createDocument('Draft'),
          revision: 1,
        },
      },
    ]);
    expect(revalidated.size).toBe(0);
    const change = await readLastChange();
    expect(change).toMatchObject({
      action: 'essay.restore',
      summary: 'restored an earlier version of the essay “Seer stones”',
      authorId: `test-${role}`,
      entries: [{ entityType: 'essayDraft' }],
    });

    await history.undoChange.mutate(change.id);
    expect(await readEssays()).toMatchObject([
      { document: { draft: createDocument('Draft') } },
    ]);
  });
});

describe.each(NOT_EDITORS)('someone %s', (visitor) => {
  test('cannot see the history or restore a version', async () => {
    const { essay } = await seedHistory();
    const change = await readLastChange();
    const before = await readEssays();
    const { history } = as(visitor);

    const refused = {
      code: 'UNAUTHORIZED',
      message:
        visitor === 'user'
          ? 'Only editors and people who can open an essay can see the history'
          : 'UNAUTHORIZED',
    };
    for (const request of [
      () => history.getChanges.query({}),
      () => history.getChanges.query({ type: 'essay', itemId: essay.id }),
      () => history.getChange.query(change.id),
      () => history.getAuthors.query(),
    ]) {
      expect(await refusal(request())).toEqual(refused);
    }
    expect(
      await refusal(
        history.restoreEssayVersion.mutate({
          entryId: change.entries[0]!.id,
          side: 'before',
        })
      )
    ).toEqual(
      visitor === 'user'
        ? {
            code: 'FORBIDDEN',
            message: 'You do not have access to this essay',
          }
        : refused
    );
    expect(await readEssays()).toEqual(before);
    expect(await readChanges()).toHaveLength(3);
  });
});

test('the filters', async () => {
  const { event, topic, essay } = await seedHistory();
  const other = await seedEvent({ text: 'Other' });
  await timeline.deleteTimeline.mutate(other.id);
  const deleted = 'deleted the event “Other”';

  for (const [filter, summaries] of [
    [{ authorId: 'test-admin' }, [topicSummary]],
    [{ via: 'MCP' }, [draftSummary]],
    [{ via: 'WEBSITE' }, [deleted, topicSummary, eventSummary]],
    [{ type: 'event' }, [deleted, eventSummary]],
    [{ type: 'event', itemId: String(event.id) }, [eventSummary]],
    [{ type: 'topic', itemId: String(topic.id) }, [topicSummary]],
    [{ type: 'essay', itemId: essay.id }, [draftSummary]],
    [{ type: 'essay', authorId: 'test-admin' }, []],
  ] as const) {
    const { changes } = await history.getChanges.query(filter);
    expect(changes.map(({ summary }) => summary)).toEqual(summaries);
  }
});

test('older changes come on the next page', async () => {
  const createdAt = new Date('2026-01-01T00:00:00Z');
  await prisma.change.createMany({
    data: Array.from({ length: 65 }, (_, i) => ({
      status: 'APPLIED' as const,
      via: 'WEBSITE' as const,
      action: 'event.update',
      summary: `${i}`,
      authorName: 'Someone',
      // Many at the same moment, which must not be skipped or repeated
      createdAt,
    })),
  });
  const seen: string[] = [];
  let cursor: string | undefined;
  const sizes: number[] = [];
  do {
    const answer = await history.getChanges.query({ cursor });
    sizes.push(answer.changes.length);
    seen.push(...answer.changes.map(({ id }) => id));
    cursor = answer.nextCursor;
  } while (cursor);
  expect(sizes).toEqual([30, 30, 5]);
  expect(new Set(seen).size).toBe(65);
});

describe('the old and new values', () => {
  const getLast = async () =>
    history.getChange.query((await readLastChange()).id);

  test('of an event', async () => {
    const from = await seedTopic();
    const to = await seedTopic({ name: 'Plates' });
    const { id } = await seedEvent({ topicIds: [from.id] });
    await timeline.updateTimeline.mutate({
      id,
      version: 0,
      date: '1827-09',
      links: [{ link: 'https://example.com/new', note: 'Page 4' }],
      topicIds: [to.id],
    });
    expect(await getLast()).toMatchObject({
      isUndo: false,
      undo: { type: 'ready' },
      entries: [
        {
          type: 'event',
          itemId: String(id),
          title: 'Joseph obtains the plates',
          versions: [],
          rows: [
            {
              label: 'Date',
              before: 'September 22, 1827',
              after: 'About September 1827',
            },
            { label: 'Topics', before: 'Translation', after: 'Plates' },
            {
              label: 'Links',
              before: 'https://example.com/plates',
              after: 'https://example.com/new\nPage 4',
            },
          ],
        },
      ],
    });

    await timeline.deleteTimeline.mutate(id);
    expect((await getLast()).entries).toMatchObject([
      { rows: [{ label: 'Status', before: 'Not deleted', after: 'Deleted' }] },
    ]);
  });

  test('of a topic and the details of an essay', async () => {
    const { id: pageId } = await seedEssay();
    const { id } = await seedTopic();
    await timeline.updateCategory.mutate({ id, version: 0, pageId });
    expect((await getLast()).entries).toMatchObject([
      { rows: [{ label: 'Essay', before: null, after: 'Seer stones' }] },
    ]);

    await page.updateEssayDetails.mutate({
      pageId,
      details: { title: 'Stones', description: 'About them', url: 'stones' },
    });
    expect((await getLast()).entries).toMatchObject([
      {
        rows: [
          { label: 'Title', before: 'Seer stones', after: 'Stones' },
          {
            label: 'Address',
            before: '/essays/seer-stones',
            after: '/essays/stones',
          },
        ],
      },
    ]);
  });

  test('of the text of an essay', async () => {
    const { id: pageId } = await seedEssay();
    await editAsClaude(pageId, 0, 'By Claude');
    expect((await getLast()).entries).toMatchObject([
      {
        versions: ['before', 'after'],
        rows: [{ label: 'Text', before: 'Draft', after: 'By Claude' }],
      },
    ]);

    await page.publishEssay.mutate({ pageId, revision: 1 });
    expect((await getLast()).entries).toMatchObject([
      {
        versions: ['after'],
        rows: [
          {
            label: 'Readers',
            before: 'Readers cannot see it',
            after: 'Readers can see it',
          },
          { label: 'Text', before: null, after: 'By Claude' },
        ],
      },
    ]);
  });

  test('of a change that does not exist', async () => {
    expect(await refusal(history.getChange.query('none'))).toEqual({
      code: 'NOT_FOUND',
      message: 'This change does not exist',
    });
  });
});

test('versions that cannot be restored', async () => {
  const { id: pageId } = await seedEssay();
  await page.publishEssay.mutate({ pageId, revision: 0 });
  const published = (await readLastChange()).entries[0]!.id;
  const event = await seedEvent();
  await timeline.deleteTimeline.mutate(event.id);
  const notAnEssay = (await readLastChange()).entries[0]!.id;
  const restore = (entryId: string, side: 'before' | 'after') =>
    refusal(history.restoreEssayVersion.mutate({ entryId, side }));

  const missing = {
    code: 'NOT_FOUND',
    message: 'This version of an essay does not exist',
  };
  expect(await restore('none', 'after')).toEqual(missing);
  expect(await restore(notAnEssay, 'after')).toEqual(missing);
  // It was not published before
  expect(await restore(published, 'before')).toEqual(missing);

  await page.deletePage.mutate(pageId);
  const before = await readEssays();
  expect(await restore(published, 'after')).toEqual({
    code: 'NOT_FOUND',
    message: 'This essay does not exist or was deleted',
  });
  expect(await readEssays()).toEqual(before);
  expect(await readChanges()).toHaveLength(3);
});
