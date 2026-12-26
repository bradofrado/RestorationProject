import { describe, expect, test } from 'vitest';
import { seedEssay } from '../fixtures/essays';
import {
  midnightInUtah,
  readEvent,
  readTimeline,
  seedEvent,
  seedTopic,
} from '../fixtures/events';
import { as, refusal } from '../support/client';
import { EDITORS, NOT_EDITORS } from '../support/refused';
import { revalidated } from '../support/revalidated';

const link = { link: 'https://example.com/source', note: 'Page 4' };
const newEvent = {
  date: '1829-04-07',
  endDate: '1829-06-01',
  text: 'Oliver Cowdery starts writing',
  links: [link],
  subcategory: 'Scribes',
  x: 0.25,
  y: 0.5,
  mapImage: 'north-eastern-us',
};
const storedEvent = {
  ...newEvent,
  date: new Date('1829-04-07T12:00:00Z'),
  endDate: new Date('1829-06-01T12:00:00Z'),
  type: 'EXACT',
  links: JSON.stringify([link]),
};
const eventPages = ['/', '/timeline', '/sources', '/map'];

describe.each(EDITORS)('the role %s', (role) => {
  const { timeline } = as(role);

  test('adds an event', async () => {
    const topic = await seedTopic();
    const event = await timeline.createTimeline.mutate({
      ...newEvent,
      topicIds: [topic.id],
    });

    expect(event).toMatchObject({
      ...newEvent,
      version: 0,
      categories: [{ id: topic.id, name: topic.name }],
    });
    expect(await readEvent(event.id)).toMatchObject({
      ...storedEvent,
      topicIds: [topic.id],
      isDeleted: false,
      version: 0,
    });
  });

  test('changes an event and its topics', async () => {
    const [from, to] = [await seedTopic(), await seedTopic({ name: 'Plates' })];
    const { id } = await seedEvent({ topicIds: [from.id] });
    const event = await timeline.updateTimeline.mutate({
      ...newEvent,
      id,
      version: 0,
      topicIds: [to.id],
    });

    expect(event).toMatchObject({ ...newEvent, id, version: 1 });
    expect(await readEvent(id)).toMatchObject({
      ...storedEvent,
      topicIds: [to.id],
      version: 1,
    });
  });

  test('deletes an event, which keeps its row', async () => {
    const topic = await seedTopic();
    const event = await seedEvent({ topicIds: [topic.id] });
    await timeline.deleteTimeline.mutate(event.id);

    expect(await readEvent(event.id)).toMatchObject({
      isDeleted: true,
      text: event.text,
      topicIds: [topic.id],
      version: 1,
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

    for (const request of [
      () =>
        timeline.createTimeline.mutate({ ...newEvent, topicIds: [topic.id] }),
      () => timeline.updateTimeline.mutate({ id, version: 0, text: 'Changed' }),
      () => timeline.deleteTimeline.mutate(id),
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
});

describe('dates', () => {
  const { timeline } = as('edit');

  test.each([
    ['1830-04-06', 'EXACT', '1830-04-06'],
    ['1830-04', 'ESTIMATE_MONTH', '1830-04-01'],
    ['1830', 'ESTIMATE_YEAR', '1830-01-01'],
  ])('%s is stored at noon in UTC as %s', async (date, type, day) => {
    const event = await timeline.createTimeline.mutate({
      ...newEvent,
      date,
      endDate: null,
      topicIds: [],
    });
    expect(event).toMatchObject({ date, endDate: null });
    expect(await readEvent(event.id)).toMatchObject({
      date: new Date(`${day}T12:00:00Z`),
      endDate: null,
      type,
    });
  });

  test('a change to only the text leaves the stored dates alone', async () => {
    const dates = {
      date: midnightInUtah('1819-07-01'),
      endDate: midnightInUtah('1819-07-08'),
    };
    const { id } = await seedEvent(dates);
    await timeline.updateTimeline.mutate({ id, version: 0, text: 'Changed' });
    expect(await readEvent(id)).toMatchObject({ ...dates, text: 'Changed' });
  });

  test('sending the same estimated date keeps its more exact day', async () => {
    const date = midnightInUtah('1830-04-20');
    const { id } = await seedEvent({ date, type: 'ESTIMATE_MONTH' });
    await timeline.updateTimeline.mutate({ id, version: 0, date: '1830-04' });
    expect(await readEvent(id)).toMatchObject({ date, type: 'ESTIMATE_MONTH' });
  });

  test('a date can be removed', async () => {
    const { id } = await seedEvent();
    await timeline.updateTimeline.mutate({ id, version: 0, date: null });
    expect(await readEvent(id)).toMatchObject({ date: null, endDate: null });
  });

  const isExact =
    'An event can only have an end date when both dates are exact';
  test.each([
    [
      { date: '1830-02-30' },
      '"1830-02-30" is not a date such as 1830-04-06, 1830-04 or 1830',
    ],
    [{ date: '1830-04' }, isExact],
    [{ date: null }, isExact],
    [{ endDate: '1830' }, isExact],
    [{ endDate: '1819-06-30' }, 'The end date cannot be before the date'],
    // The other date is the stored one
    [{ date: '1819-07-09' }, 'The end date cannot be before the date'],
  ])('%j is refused', async (dates, message) => {
    const old = { date: '1819-07-01', endDate: '1819-07-08' };
    const { id } = await seedEvent({
      date: midnightInUtah(old.date),
      endDate: midnightInUtah(old.endDate),
    });
    const before = await readTimeline();
    const error = { code: 'BAD_REQUEST', message };

    const update = timeline.updateTimeline.mutate({ id, version: 0, ...dates });
    expect(await refusal(update)).toEqual(error);
    const create = timeline.createTimeline.mutate({
      ...newEvent,
      ...old,
      ...dates,
      topicIds: [],
    });
    expect(await refusal(create)).toEqual(error);
    expect(await readTimeline()).toEqual(before);
  });
});

describe('two people', () => {
  const conflict = {
    code: 'CONFLICT',
    message:
      'Someone else changed this event. Copy anything you need, then reload the page to see their version',
  };

  test('cannot overwrite each other', async () => {
    const [topic, other] = [
      await seedTopic(),
      await seedTopic({ name: 'Plates' }),
    ];
    const { id } = await seedEvent({ topicIds: [topic.id] });
    await as('edit').timeline.updateTimeline.mutate({
      id,
      version: 0,
      text: 'First',
    });
    const before = await readTimeline();
    const late = as('admin').timeline.updateTimeline.mutate({
      id,
      version: 0,
      text: 'Second',
      topicIds: [other.id],
    });
    expect(await refusal(late)).toEqual(conflict);
    expect(await readTimeline()).toEqual(before);
  });

  test('cannot both save at the same moment', async () => {
    const { id } = await seedEvent();
    const results = await Promise.allSettled(
      ['a', 'b', 'c', 'd'].map((text) =>
        as('edit').timeline.updateTimeline.mutate({ id, version: 0, text })
      )
    );
    const saved = results.filter(({ status }) => status === 'fulfilled');
    expect(saved).toHaveLength(1);
    expect(await readEvent(id)).toMatchObject({ version: 1 });
  });
});

describe('an editor is refused', () => {
  const { timeline } = as('edit');

  test('a link that is not a web page', async () => {
    const bad = [link, { link: 'javascript:alert(1)' }];
    const { id } = await seedEvent();
    const before = await readTimeline();
    const error = {
      code: 'BAD_REQUEST',
      message:
        'The link "javascript:alert(1)" must start with https:// or http://',
    };
    for (const request of [
      () => timeline.updateTimeline.mutate({ id, version: 0, links: bad }),
      () =>
        timeline.createTimeline.mutate({
          ...newEvent,
          links: bad,
          topicIds: [],
        }),
    ]) {
      expect(await refusal(request())).toEqual(error);
    }
    expect(await readTimeline()).toEqual(before);
  });

  test('a topic that does not exist', async () => {
    const { id } = await seedEvent();
    const before = await readTimeline();
    const error = { code: 'BAD_REQUEST', message: 'There is no topic 99' };
    for (const request of [
      () => timeline.updateTimeline.mutate({ id, version: 0, topicIds: [99] }),
      () => timeline.createTimeline.mutate({ ...newEvent, topicIds: [99] }),
    ]) {
      expect(await refusal(request())).toEqual(error);
    }
    expect(await readTimeline()).toEqual(before);
  });

  test('an event that does not exist or was deleted', async () => {
    const { id } = await seedEvent({ isDeleted: true });
    const before = await readTimeline();
    for (const request of [
      () => timeline.updateTimeline.mutate({ id, version: 0, text: 'Text' }),
      () => timeline.deleteTimeline.mutate(id),
      () => timeline.deleteTimeline.mutate(99),
    ]) {
      expect(await refusal(request())).toEqual({
        code: 'NOT_FOUND',
        message: 'This event does not exist or was deleted',
      });
    }
    expect(await readTimeline()).toEqual(before);
  });
});

test('an old bad link does not block a change to another field', async () => {
  const links = JSON.stringify([{ link: 'new link' }]);
  const { id } = await seedEvent({ links });
  await as('edit').timeline.updateTimeline.mutate({
    id,
    version: 0,
    text: 'Changed',
  });
  expect(await readEvent(id)).toMatchObject({ text: 'Changed', links });
});

test('every change revalidates the pages that show events', async () => {
  const { timeline } = as('edit');
  await seedEssay({ url: 'live', published: [] });
  await seedEssay({ url: 'draft' });
  await seedEssay({ url: 'deleted', published: [], isDeleted: true });
  const { id } = await seedEvent();

  for (const request of [
    () => timeline.createTimeline.mutate({ ...newEvent, topicIds: [] }),
    () => timeline.updateTimeline.mutate({ id, version: 0, text: 'Changed' }),
    () => timeline.deleteTimeline.mutate(id),
  ]) {
    revalidated.clear();
    await request();
    expect(revalidated).toEqual(new Set([...eventPages, '/essays/live']));
  }
});
