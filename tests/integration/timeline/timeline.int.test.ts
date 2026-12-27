import { expect, test } from 'vitest';
import { getCategories } from '~/server/dao/categoriesDAO';
import {
  getTimelineEvents,
  getTimelineOverview,
} from '~/server/dao/timelineDAO';
import { prisma } from '~/server/db';
import { getEvents, getTopics } from '~/utils/get-events';
import { seedEssay } from '../fixtures/essays';
import { midnightInUtah, seedEvent, seedTopic } from '../fixtures/events';

const seedTimeline = async () => {
  const revelations = await seedTopic({ name: 'D&C/Revelations' });
  const zion = await seedTopic({ name: 'Zion' });
  const deleted = await seedTopic({ name: 'Secret', isDeleted: true });
  await seedTopic({ name: 'Empty' });
  const topicIds = [revelations.id];
  const shown = [
    await seedEvent({ topicIds: [zion.id, revelations.id, deleted.id] }),
    await seedEvent({
      topicIds,
      date: midnightInUtah('1819-07-01'),
      endDate: midnightInUtah('1819-07-08'),
    }),
    await seedEvent({
      topicIds,
      date: midnightInUtah('1852-01-01'),
      type: 'ESTIMATE_YEAR',
    }),
    // At the same moment as the first one
    await seedEvent({ topicIds: [zion.id] }),
  ];
  await seedEvent({ topicIds, isDeleted: true, text: 'Secret' });
  await seedEvent({ topicIds, date: null, text: 'Undated' });
  await seedEvent({ topicIds: [deleted.id], text: 'Only in a deleted topic' });
  await seedEvent({ text: 'In no topic' });
  return shown.map(({ id }) => id);
};

test('has the same events and topics as the other pages, in order', async () => {
  const [plates, first, last, tie] = await seedTimeline();
  const overview = await getTimelineOverview(prisma);
  expect(overview.entries.map(({ id }) => id)).toEqual([
    first,
    plates,
    tie,
    last,
  ]);

  const categories = await getCategories(prisma);
  const expected = getEvents(categories);
  expect(await getTimelineEvents(prisma, overview, overview.entries)).toEqual(
    expected
  );
  expect(overview.topics).toEqual(getTopics(categories, expected));
  expect(overview.topics.map(({ name, count }) => [name, count])).toEqual([
    ['Revelations', 3],
    ['Zion', 2],
  ]);
});

test('loads only the events that are asked for', async () => {
  await seedTimeline();
  const overview = await getTimelineOverview(prisma);
  const some = overview.entries.slice(1, 3);
  const events = await getTimelineEvents(prisma, overview, some);
  expect(events.map(({ id }) => id)).toEqual(some.map(({ id }) => id));
});

test('leaves out an event that was deleted in between', async () => {
  await seedTimeline();
  const overview = await getTimelineOverview(prisma);
  const [gone, ...others] = overview.entries;
  await prisma.timelineItem.update({
    where: { id: gone?.id },
    data: { isDeleted: true },
  });
  const events = await getTimelineEvents(prisma, overview, overview.entries);
  expect(events.map(({ id }) => id)).toEqual(others.map(({ id }) => id));
});

test('lists only published essays, without their text', async () => {
  const essay = await seedEssay({ isPublished: true });
  await seedEssay({ isPublished: false, url: 'draft' });
  const { essays } = await getTimelineOverview(prisma);
  expect(essays).toHaveLength(1);
  expect(Object.keys(essays[0] ?? {}).sort()).toEqual(['id', 'title', 'url']);
  expect(JSON.stringify(essay)).toContain(essays[0]?.id);
});

test('is empty without events', async () => {
  expect(await getTimelineOverview(prisma)).toEqual({
    entries: [],
    topics: [],
    essays: [],
  });
});
