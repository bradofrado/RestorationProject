import { describe, expect, test } from 'vitest';
import { prisma } from '~/server/db';
import { recordChange } from '~/server/changes';
import {
  claude,
  editAsClaude,
  readChanges,
  readLastChange,
  readStoredValues,
} from '../fixtures/changes';
import { createDocument, seedEssay } from '../fixtures/essays';
import { seedEvent, seedTopic } from '../fixtures/events';
import { as, refusal } from '../support/client';
import { KINDS, PUBLISHING } from './kinds';

describe.each([...KINDS, ...PUBLISHING])('$name', (kind) => {
  test('is recorded once, with who did it', async () => {
    const change = await kind.prepare();
    expect(await readChanges()).toEqual([]);
    await change();

    const isClaude = kind.type === 'essayDraft';
    expect(await readChanges()).toMatchObject([
      {
        status: 'APPLIED',
        via: isClaude ? 'MCP' : 'WEBSITE',
        clientName: isClaude ? 'Claude' : null,
        action: kind.action,
        summary: kind.summary,
        authorId: 'test-edit',
        authorName: 'Test edit',
        undoesId: null,
        entries: [
          {
            entityType: kind.type,
            op: kind.op,
            before: kind.op === 'create' ? null : { v: 1 },
            after: { v: 1 },
          },
        ],
      },
    ]);
  });

  test('is not saved when writing the log entry fails', async () => {
    const change = await kind.prepare();
    const before = await readStoredValues();
    await prisma.$executeRaw`ALTER TABLE "ChangeEntry" ADD CONSTRAINT "fails" CHECK ("seq" < 0)`;
    try {
      await expect(change()).rejects.toThrow();
    } finally {
      await prisma.$executeRaw`ALTER TABLE "ChangeEntry" DROP CONSTRAINT "fails"`;
    }
    expect(await readStoredValues()).toEqual(before);
    expect(await readChanges()).toEqual([]);
  });
});

test('the copies of an event hold everything as it was stored', async () => {
  const topics = [await seedTopic(), await seedTopic({ name: 'Plates' })];
  const ids = topics.map(({ id }) => id);
  const { id } = await seedEvent({ topicIds: ids.slice().reverse() });
  await as('edit').timeline.updateTimeline.mutate({
    id,
    version: 0,
    text: 'Changed',
  });

  const before = {
    v: 1,
    date: '1827-09-22T06:59:56.000Z',
    endDate: null,
    type: 'EXACT',
    text: 'Joseph obtains the plates',
    subcategory: null,
    links: JSON.stringify([{ link: 'https://example.com/plates' }]),
    x: null,
    y: null,
    mapImage: null,
    topicIds: ids,
    isDeleted: false,
  };
  expect((await readLastChange()).entries).toMatchObject([
    { entityId: String(id), before, after: { ...before, text: 'Changed' } },
  ]);
});

test('what people type on the website is not recorded', async () => {
  const { id: pageId } = await seedEssay();
  await as('edit').page.saveEssayDraft.mutate({
    pageId,
    revision: 0,
    document: createDocument('Typed'),
  });
  expect(await readChanges()).toEqual([]);

  // But it is in the copy from before the next edit by Claude
  await editAsClaude(pageId, 1, 'By Claude');
  expect((await readLastChange()).entries).toMatchObject([
    {
      before: { draft: createDocument('Typed') },
      after: { draft: createDocument('By Claude') },
    },
  ]);
});

test('a save that changes nothing is not recorded', async () => {
  const { timeline, page } = as('edit');
  const event = await seedEvent();
  const topic = await seedTopic();
  const { id: pageId, title, description, url } = await seedEssay();

  await timeline.updateTimeline.mutate({
    id: event.id,
    version: 0,
    text: event.text,
  });
  await timeline.deleteCategory.mutate({ id: topic.id, isDeleted: false });
  await page.updateEssayDetails.mutate({
    pageId,
    details: { title, description, url },
  });
  await editAsClaude(pageId, 0, 'Draft');
  expect(await readChanges()).toEqual([]);
});

test('a refused change is not recorded', async () => {
  const { id } = await seedEvent();
  const { timeline } = as('edit');
  await refusal(
    timeline.updateTimeline.mutate({ id, version: 5, text: 'Changed' })
  );
  await refusal(timeline.deleteTimeline.mutate(99));
  await refusal(as('user').timeline.deleteTimeline.mutate(id));
  await expect(
    editAsClaude((await seedEssay()).id, 5, 'Old revision')
  ).rejects.toThrow('This essay was changed somewhere else');
  expect(await readChanges()).toEqual([]);
});

test('a batch is one change, with a reason', async () => {
  const events = [await seedEvent(), await seedEvent({ text: 'Another' })];
  const { changeId } = await recordChange(
    claude,
    { db: prisma, action: 'event.delete', reason: 'Duplicates' },
    async ({ tx, track }) => {
      for (const { id } of events) {
        await track('event', id);
        await tx.timelineItem.update({
          where: { id },
          data: { isDeleted: true },
        });
      }
    }
  );
  expect(await readChanges()).toMatchObject([
    {
      id: changeId,
      reason: 'Duplicates',
      summary: 'deleted 2 events',
      entries: [{ seq: 0 }, { seq: 1 }],
    },
  ]);

  await as('edit').history.undoChange.mutate(changeId ?? '');
  expect((await readStoredValues()).events).toMatchObject([
    { isDeleted: false },
    { isDeleted: false },
  ]);
});

test('changes at the same moment are recorded one after the other', async () => {
  const { id: pageId } = await seedEssay();
  await Promise.all(
    ['One', 'Two', 'Three'].map((title) =>
      as('edit').page.updateEssayDetails.mutate({
        pageId,
        details: { title, description: 'About them', url: 'seer-stones' },
      })
    )
  );

  const titles = (await readChanges()).map(({ entries }) => {
    const { before, after } = entries[0] as unknown as {
      before: { title: string };
      after: { title: string };
    };
    return [before.title, after.title];
  });
  expect(titles).toHaveLength(3);
  // Each starts from what the one before it saved
  const starts = titles.map(([before]) => before).sort();
  const ends = titles.map(([, after]) => after);
  const last = (await readStoredValues()).essays[0]?.title;
  expect(starts).toEqual(
    ['Seer stones', ...ends.filter((title) => title !== last)].sort()
  );
});
