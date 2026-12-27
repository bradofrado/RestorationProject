import { describe, expect, test } from 'vitest';
import { prisma } from '~/server/db';
import {
  readChanges,
  readLastChange,
  readStoredValues,
} from '../fixtures/changes';
import { seedEssay } from '../fixtures/essays';
import { readEvent, seedEvent, seedTopic } from '../fixtures/events';
import { as } from '../support/client';
import { claudeFor } from '../support/mcp';
import { revalidated } from '../support/revalidated';

const { ask, refusal } = claudeFor('admin');
const website = as('admin');

const change = (id: number, version: number, fields: object = {}) =>
  ask('update_events', {
    events: [{ id, version, subcategory: 'Hill', ...fields }],
    reason: 'More exact',
  });
const suggest = async (id: number) => {
  const { changeId } = await ask('delete_events', {
    ids: [id],
    reason: 'Not needed',
    suggest: true,
  });
  return changeId as string;
};

const expectNoChange = async <T>(run: () => Promise<T>) => {
  const before = [await readStoredValues(), await readChanges()];
  revalidated.clear();
  const result = await run();
  expect([await readStoredValues(), await readChanges()]).toEqual(before);
  expect(revalidated.size).toBe(0);
  return result;
};

describe('undo_change', () => {
  test('shows what would happen, and then does it', async () => {
    const { id } = await seedEvent({ subcategory: 'Old' });
    const before = await readStoredValues();
    const { changeId } = await change(id, 0);

    const preview = await expectNoChange(() =>
      ask('undo_change', { changeId })
    );
    expect(preview).toMatchObject({
      status: 'preview',
      canUndo: true,
      effects: [
        {
          type: 'event',
          id,
          effect: 'put back',
          fields: [{ field: 'Subcategory', now: 'Hill', afterUndo: 'Old' }],
        },
      ],
    });

    const undone = await ask('undo_change', {
      changeId,
      confirm: true,
      reason: 'It was right before',
    });
    expect(undone.status).toBe('applied');
    expect(await readStoredValues()).toEqual(before);
    expect(revalidated).toContain('/timeline');
    expect(await readLastChange()).toMatchObject({
      id: undone.changeId,
      action: 'undo',
      undoesId: changeId,
      via: 'MCP',
      reason: 'It was right before',
    });

    await ask('undo_change', { changeId: undone.changeId, confirm: true });
    expect((await readEvent(id)).subcategory).toBe('Hill');
    expect(await ask('undo_change', { changeId })).toMatchObject({
      canUndo: false,
      why: 'It was already undone.',
    });
  });

  test('is refused when something changed since', async () => {
    const { id } = await seedEvent();
    const { changeId } = await change(id, 0);
    await website.timeline.updateTimeline.mutate({
      id,
      version: 1,
      subcategory: 'Other',
    });
    expect(
      await expectNoChange(() => ask('undo_change', { changeId }))
    ).toMatchObject({
      canUndo: false,
      laterChanges: [{ who: 'Test admin' }],
    });
    expect(
      await expectNoChange(() =>
        refusal('undo_change', { changeId, confirm: true })
      )
    ).toContain('it was changed since: Test admin changed the event');
  });

  test.each([{}, { confirm: true }])(
    'only undoes what this person did to the timeline, with %o',
    async (options) => {
      const { id } = await seedEvent();
      await as('edit').timeline.deleteTimeline.mutate(id);
      const others = await readLastChange();
      const essay = await seedEssay();
      await website.page.deletePage.mutate(essay.id);
      const ofEssay = await readLastChange();
      const pending = await suggest((await seedEvent()).id);

      const refuse = (changeId: string) =>
        expectNoChange(() => refusal('undo_change', { changeId, ...options }));
      expect(await refuse(others.id)).toBe(
        'Someone else made this change, so it can only be undone on the website'
      );
      expect(await refuse(ofEssay.id)).toBe(
        'Changes to essays can only be undone on the website'
      );
      expect(await refuse(pending)).toBe('This change does not exist');
      expect(await refuse('unknown')).toBe('This change does not exist');
    }
  );
});

describe('withdraw_suggestion', () => {
  test('takes back a suggestion once', async () => {
    const changeId = await suggest((await seedEvent()).id);
    expect(await ask('withdraw_suggestion', { changeId })).toMatchObject({
      status: 'withdrawn',
    });
    const withdrawn = await readLastChange();
    expect(withdrawn.status).toBe('WITHDRAWN');
    expect(withdrawn.closedAt).toBeInstanceOf(Date);
    await expectNoChange(() => refusal('withdraw_suggestion', { changeId }));
  });

  test("refuses someone else's suggestion, and what was applied", async () => {
    const { id } = await seedEvent();
    const suggestion = await suggest(id);
    await prisma.change.update({
      where: { id: suggestion },
      data: { authorId: 'test-edit' },
    });
    const { changeId } = await change(id, 0);
    for (const wrong of [suggestion, changeId]) {
      expect(
        await expectNoChange(() =>
          refusal('withdraw_suggestion', { changeId: wrong })
        )
      ).toContain('has no suggestion with this id');
    }
  });
});

describe('list_changes', () => {
  interface Answer {
    changes: { id: string; [field: string]: unknown }[];
    nextCursor?: string;
  }
  const list = (input?: object) => ask<Answer>('list_changes', input);

  test('lists what happened to the timeline, newest first', async () => {
    const [first, second] = [await seedEvent(), await seedEvent()];
    const { changeId } = await change(first.id, 0);
    await as('edit').timeline.deleteTimeline.mutate(second.id);
    const essay = await seedEssay();
    await website.page.deletePage.mutate(essay.id);
    await suggest(first.id);

    const { changes } = await list();
    expect(changes).toMatchObject([
      { who: 'Test edit', isByThisPerson: false, eventIds: [second.id] },
      {
        id: changeId,
        status: 'applied',
        who: 'Claude for Test admin',
        isByThisPerson: true,
        reason: 'More exact',
        isUndone: false,
        eventIds: [first.id],
      },
    ]);
    // Only what Claude needs
    expect(JSON.stringify(changes)).not.toContain('@');

    expect((await list({ eventId: first.id })).changes).toMatchObject([
      { id: changeId },
    ]);
    const page = await list({ limit: 1 });
    expect(page.changes).toHaveLength(1);
    expect(
      (await list({ limit: 1, cursor: page.nextCursor })).changes
    ).toMatchObject([{ id: changeId }]);
  });

  test("lists this person's suggestions with the notes", async () => {
    const { id } = await seedEvent();
    const [waiting, rejected, others] = [
      await suggest(id),
      await suggest(id),
      await suggest(id),
    ];
    await change(id, 0);
    await prisma.change.update({
      where: { id: rejected },
      data: { status: 'REJECTED', reviewNote: 'It is needed' },
    });
    await prisma.change.update({
      where: { id: others },
      data: { authorId: 'test-edit' },
    });
    expect((await list({ mySuggestions: true })).changes).toMatchObject([
      { id: rejected, status: 'rejected', reviewNote: 'It is needed' },
      { id: waiting, status: 'waiting_for_review' },
    ]);
  });
});

test('the website can show only one change, for the links in answers', async () => {
  const topic = await seedTopic();
  const { id } = await seedEvent({ topicIds: [topic.id] });
  const { changeId } = await change(id, 0);
  await change(id, 1, { subcategory: 'Other' });
  const { changes } = await website.history.getChanges.query({
    id: changeId as string,
  });
  expect(changes.map(({ id }) => id)).toEqual([changeId]);
});
