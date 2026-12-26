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

const newTopic = {
  id: -1,
  name: 'Witnesses',
  pageId: null,
  color: '#123456' as const,
  items: [],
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
    });

    expect(topic).toMatchObject({ id, name: 'Witnesses' });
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
    expect(await timeline.getCategories.query({})).toMatchObject([{ id }]);
  });
});

describe.each(NOT_EDITORS)('someone %s', (visitor) => {
  test('cannot add, change or delete a topic', async () => {
    const { id } = await seedTopic();
    const before = await readTimeline();
    const { timeline } = as(visitor);

    for (const request of [
      () => timeline.createCategory.mutate(newTopic),
      () => timeline.updateCategory.mutate({ ...newTopic, id }),
      () => timeline.deleteCategory.mutate({ id, isDeleted: true }),
    ]) {
      expect(await refusal(request())).toEqual({
        code: 'UNAUTHORIZED',
        message: 'UNAUTHORIZED',
      });
    }
    expect(await readTimeline()).toEqual(before);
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
