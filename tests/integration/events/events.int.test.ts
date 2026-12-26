import { describe, expect, test } from 'vitest';
import {
  midnightInUtah,
  readEvent,
  readTimeline,
  seedEvent,
  seedTopic,
} from '../fixtures/events';
import { as, refusal } from '../support/client';
import { EDITORS, NOT_EDITORS } from '../support/refused';

const link = { link: 'https://example.com/source', note: 'Page 4' };
const newEvent = {
  id: -1,
  date: midnightInUtah('1829-04-07'),
  endDate: midnightInUtah('1829-06-01'),
  text: 'Oliver Cowdery starts writing',
  links: [link],
  subcategory: 'Scribes',
  type: 'EXACT' as const,
  x: 0.25,
  y: 0.5,
  mapImage: 'north-eastern-us',
};

describe.each(EDITORS)('the role %s', (role) => {
  test('adds an event', async () => {
    const topic = await seedTopic();
    const event = await as(role).timeline.createTimeline.mutate({
      ...newEvent,
      categories: [topic],
    });

    expect(event).toMatchObject({
      text: newEvent.text,
      links: [link],
      categories: [{ id: topic.id, name: topic.name }],
    });
    expect(await readEvent(event.id)).toMatchObject({
      ...newEvent,
      id: event.id,
      links: JSON.stringify([link]),
      topicIds: [topic.id],
      isDeleted: false,
    });
  });

  test('changes an event and its topics', async () => {
    const [from, to] = [await seedTopic(), await seedTopic({ name: 'Plates' })];
    const { id } = await seedEvent({ topicIds: [from.id] });
    const event = await as(role).timeline.updateTimeline.mutate({
      ...newEvent,
      id,
      categories: [to],
    });

    expect(event).toMatchObject({ id, text: newEvent.text });
    expect(await readEvent(id)).toMatchObject({
      ...newEvent,
      id,
      links: JSON.stringify([link]),
      topicIds: [to.id],
    });
  });

  test('deletes an event, which keeps its row', async () => {
    const topic = await seedTopic();
    const event = await seedEvent({ topicIds: [topic.id] });
    await as(role).timeline.deleteTimeline.mutate(event.id);

    expect(await readEvent(event.id)).toMatchObject({
      isDeleted: true,
      text: event.text,
      topicIds: [topic.id],
    });
    const shown = await as('signed out').timeline.getCategory.query(topic.id);
    expect(shown.items).toEqual([]);
  });
});

describe.each(NOT_EDITORS)('someone %s', (visitor) => {
  test('cannot add, change or delete an event', async () => {
    const topic = await seedTopic();
    const { id } = await seedEvent({ topicIds: [topic.id] });
    const before = await readTimeline();
    const { timeline } = as(visitor);
    const event = { ...newEvent, categories: [topic] };

    for (const request of [
      () => timeline.createTimeline.mutate(event),
      () => timeline.updateTimeline.mutate({ ...event, id }),
      () => timeline.deleteTimeline.mutate(id),
    ]) {
      expect(await refusal(request())).toEqual({
        code: 'UNAUTHORIZED',
        message: 'UNAUTHORIZED',
      });
    }
    expect(await readTimeline()).toEqual(before);
  });
});
