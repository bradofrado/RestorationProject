import { describe, expect, test } from 'vitest';
import {
  readChanges,
  readLastChange,
  readStoredValues,
} from '../fixtures/changes';
import { seedEssay } from '../fixtures/essays';
import { readEvent, readTimeline, seedTopic } from '../fixtures/events';
import { claudeFor } from '../support/mcp';
import { EDITORS } from '../support/refused';
import { revalidated } from '../support/revalidated';

const reason = 'No topic fits these events';
const input = { name: 'Witnesses', reason };

/** Returns why it was refused, after checking that nothing was written */
const refuse = async (person: 'user' | 'admin', args: object) => {
  const before = [await readStoredValues(), await readChanges()];
  revalidated.clear();
  const message = await claudeFor(person).refusal('create_topic', args);
  expect([await readStoredValues(), await readChanges()]).toEqual(before);
  expect(revalidated.size).toBe(0);
  return message;
};

describe.each(EDITORS)('create_topic for the role %s', (role) => {
  const { ask } = claudeFor(role);

  test('adds a topic that events can be filed under', async () => {
    await seedEssay({ url: 'published', isPublished: true });
    const answer = await ask<{ changeId: string; topicId: number }>(
      'create_topic',
      { ...input, name: '  Witnesses ', color: '#5583B4' }
    );

    const change = await readLastChange();
    expect(answer).toEqual({
      status: 'applied',
      message: 'This is live on the site.',
      changeId: change.id,
      url: `https://witnesses.test/edit/history?id=${change.id}`,
      topicId: answer.topicId,
    });
    expect((await readTimeline()).topics).toMatchObject([
      {
        id: answer.topicId,
        name: 'Witnesses',
        color: '#5583B4',
        pageId: null,
        isDeleted: false,
      },
    ]);
    expect(change).toMatchObject({
      status: 'APPLIED',
      via: 'MCP',
      clientName: 'Claude',
      action: 'topic.create',
      summary: 'added the topic “Witnesses”',
      reason,
      authorId: `test-${role}`,
      entries: [
        {
          op: 'create',
          entityType: 'topic',
          entityId: String(answer.topicId),
          before: null,
        },
      ],
    });
    expect(Array.from(revalidated)).toEqual(
      expect.arrayContaining(['/', '/timeline', '/sources', '/map'])
    );

    expect(await ask('list_topics')).toEqual({
      topics: [
        {
          id: answer.topicId,
          name: 'Witnesses',
          eventCount: 0,
          subcategories: [],
        },
      ],
    });
    const { eventIds } = await ask<{ eventIds: number[] }>('add_events', {
      events: [
        {
          date: '1829-06',
          text: 'Three men say that an angel showed them the plates',
          topicIds: [answer.topicId],
          links: [
            { link: 'https://example.com/witnesses', quote: 'an angel came' },
          ],
        },
      ],
      reason,
    });
    expect((await readEvent(eventIds[0] ?? 0)).topicIds).toEqual([
      answer.topicId,
    ]);
  });

  test('can be undone', async () => {
    const { changeId, topicId } = await ask('create_topic', input);
    expect(await ask('undo_change', { changeId })).toMatchObject({
      status: 'preview',
      canUndo: true,
      effects: [
        { type: 'topic', id: topicId, text: 'Witnesses', effect: 'deleted' },
      ],
    });
    await ask('undo_change', { changeId, confirm: true });
    expect(await ask('list_topics')).toEqual({ topics: [] });
    expect((await readTimeline()).topics).toMatchObject([{ isDeleted: true }]);
  });
});

test('a topic gets the color of new topics on the website by default', async () => {
  await claudeFor('admin').ask('create_topic', input);
  expect((await readTimeline()).topics).toMatchObject([{ color: '#f1635c' }]);
});

describe('create_topic is refused', () => {
  test('for people who are not editors', async () => {
    expect(await refuse('user', input)).toBe(
      'Only editors and admins can do this'
    );
  });

  test.each([false, true])(
    'when the name is used, with isDeleted %s',
    async (isDeleted) => {
      await seedTopic({ name: 'Witnesses', isDeleted });
      expect(await refuse('admin', input)).toBe(
        'Another topic, maybe a deleted one, already has this name'
      );
    }
  );

  test.each([
    ['an empty name', { name: '  ' }, 'name'],
    ['a name that is too long', { name: 'a'.repeat(201) }, 'name'],
    ['no reason', { reason: undefined }, 'reason'],
    ['a color that is a word', { color: 'red' }, 'color'],
    ['a color with more after it', { color: '#5583b4;x' }, 'color'],
    ['an unknown field', { pageId: 'a' }, 'pageId'],
  ])('with %s', async (_, fields, field) => {
    expect(await refuse('admin', { ...input, ...fields })).toContain(field);
  });
});
