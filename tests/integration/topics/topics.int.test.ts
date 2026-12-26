import { describe, expect, test } from 'vitest';
import {
  midnightInUtah,
  readTimeline,
  seedEvent,
  seedTopic,
} from '../fixtures/events';
import { seedEssay } from '../fixtures/essays';
import { as, refusal } from '../support/client';
import { EDITORS, NOT_EDITORS } from '../support/refused';
import { revalidated } from '../support/revalidated';

const newTopic = {
  name: 'Witnesses',
  pageId: null,
  color: '#123456' as const,
};

describe.each(EDITORS)('the role %s', (role) => {
  test('adds a topic', async () => {
    const page = await seedEssay();
    const topic = await as(role).timeline.createCategory.mutate({
      ...newTopic,
      pageId: page.id,
    });

    expect(topic).toMatchObject({ name: 'Witnesses', items: [] });
    expect((await readTimeline()).topics).toMatchObject([
      {
        id: topic.id,
        name: 'Witnesses',
        pageId: page.id,
        color: '#123456',
        isDeleted: false,
      },
    ]);
  });

  test('changes a topic without changing its events', async () => {
    const page = await seedEssay();
    const { id } = await seedTopic({ pageId: page.id });
    await seedEvent({ topicIds: [id] });
    const { events } = await readTimeline();
    const topic = await as(role).timeline.updateCategory.mutate({
      ...newTopic,
      id,
      version: 0,
    });

    expect(topic).toMatchObject({ id, name: 'Witnesses', version: 1 });
    expect(topic.items).toHaveLength(1);
    expect(await readTimeline()).toMatchObject({
      events,
      topics: [{ id, name: 'Witnesses', pageId: null, color: '#123456' }],
    });
  });

  test('deletes a topic and brings it back', async () => {
    const { id } = await seedTopic();
    const { timeline } = as(role);

    await timeline.deleteCategory.mutate({ id, isDeleted: true });
    expect((await readTimeline()).topics).toMatchObject([{ isDeleted: true }]);
    expect(await timeline.getCategories.query({})).toEqual([]);
    expect(
      await timeline.getCategories.query({ includeDeleted: true })
    ).toMatchObject([{ id, isDeleted: true }]);

    await timeline.deleteCategory.mutate({ id, isDeleted: false });
    expect(await timeline.getCategories.query({})).toMatchObject([
      { id, version: 2 },
    ]);
  });
});

describe.each(NOT_EDITORS)('someone %s', (visitor) => {
  test('cannot add, change or delete a topic', async () => {
    const { id } = await seedTopic();
    const before = await readTimeline();
    const { timeline } = as(visitor);

    for (const request of [
      () => timeline.createCategory.mutate(newTopic),
      () => timeline.updateCategory.mutate({ ...newTopic, id, version: 0 }),
      () => timeline.deleteCategory.mutate({ id, isDeleted: true }),
    ]) {
      expect(await refusal(request())).toEqual({
        code: 'UNAUTHORIZED',
        message:
          visitor === 'user'
            ? 'Only editors and admins can do this'
            : 'UNAUTHORIZED',
      });
    }
    expect(await readTimeline()).toEqual(before);
    expect(revalidated.size).toBe(0);
  });

  test('cannot see deleted topics', async () => {
    const shown = await seedTopic();
    const deleted = await seedTopic({ name: 'Secret', isDeleted: true });
    await seedEvent({ topicIds: [shown.id, deleted.id] });

    const { timeline } = as(visitor);
    expect(
      await refusal(timeline.getCategories.query({ includeDeleted: true }))
    ).toEqual({
      code: 'UNAUTHORIZED',
      message: 'Only editors and admins can see deleted topics',
    });
    // Nor through the topics of an event that is also in another one
    for (const answer of [
      await timeline.getCategories.query({}),
      await timeline.getCategory.query(shown.id),
    ]) {
      expect(JSON.stringify(answer)).not.toContain('Secret');
    }
  });

  test('reads topics with their events in order', async () => {
    const { id } = await seedTopic();
    await seedTopic({ name: 'Deleted', isDeleted: true });
    const dates = ['1830-04-06', '1827-09-22'];
    for (const day of dates) {
      await seedEvent({
        topicIds: [id],
        text: day,
        date: midnightInUtah(day),
      });
    }
    await seedEvent({ topicIds: [id], isDeleted: true });

    const { timeline } = as(visitor);
    const topics = await timeline.getCategories.query({});
    expect(topics.map((topic) => topic.id)).toEqual([id]);
    expect(topics[0]?.items.map(({ text }) => text)).toEqual(
      dates.slice().reverse()
    );
    expect(await timeline.getCategory.query(id)).toEqual(topics[0]);
  });
});

describe('an editor is refused', () => {
  const { timeline } = as('edit');

  test('a change based on an old version', async () => {
    const { id } = await seedTopic();
    await timeline.updateCategory.mutate({ id, version: 0, name: 'First' });
    const before = await readTimeline();
    expect(
      await refusal(
        timeline.updateCategory.mutate({ id, version: 0, color: '#000000' })
      )
    ).toEqual({
      code: 'CONFLICT',
      message:
        'Someone else changed this topic. Copy anything you need, then reload the page to see their version',
    });
    expect(await readTimeline()).toEqual(before);
  });

  test('a name that is used, or an essay that does not exist', async () => {
    await seedTopic({ name: 'Witnesses', isDeleted: true });
    const { id } = await seedTopic();
    const before = await readTimeline();
    const isUsed = 'Another topic, maybe a deleted one, already has this name';
    const noEssay = 'There is no such essay';
    for (const [request, message] of [
      [() => timeline.createCategory.mutate(newTopic), isUsed],
      [
        () =>
          timeline.updateCategory.mutate({ id, version: 0, name: 'Witnesses' }),
        isUsed,
      ],
      [
        () =>
          timeline.createCategory.mutate({
            ...newTopic,
            name: 'Other',
            pageId: 'none',
          }),
        noEssay,
      ],
      [
        () =>
          timeline.updateCategory.mutate({ id, version: 0, pageId: 'none' }),
        noEssay,
      ],
    ] as const) {
      expect(await refusal(request())).toEqual({
        code: 'BAD_REQUEST',
        message,
      });
    }
    expect(await readTimeline()).toEqual(before);
  });

  test('a topic that does not exist', async () => {
    for (const request of [
      () => timeline.updateCategory.mutate({ id: 99, version: 0, name: 'A' }),
      () => timeline.deleteCategory.mutate({ id: 99, isDeleted: true }),
    ]) {
      expect(await refusal(request())).toEqual({
        code: 'NOT_FOUND',
        message: 'This topic does not exist',
      });
    }
  });
});

test('every change revalidates the pages that show topics', async () => {
  const { timeline } = as('edit');
  await seedEssay({ url: 'live', published: [] });
  const { id } = await seedTopic();
  for (const request of [
    () => timeline.createCategory.mutate(newTopic),
    () => timeline.updateCategory.mutate({ id, version: 0, name: 'Changed' }),
    () => timeline.deleteCategory.mutate({ id, isDeleted: true }),
  ]) {
    revalidated.clear();
    await request();
    expect(revalidated).toEqual(
      new Set(['/', '/timeline', '/sources', '/map', '/essays/live'])
    );
  }
});
