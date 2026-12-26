import { expect, test } from 'vitest';
import { prisma } from '~/server/db';
import { type Actor } from '~/server/services/actor';
import { createEvent, updateEvent } from '~/server/services/events';
import { readTimeline, seedEvent } from '../fixtures/events';

const actor: Actor = {
  userId: 'test-edit',
  name: 'Test edit',
  role: 'edit',
  via: 'WEBSITE',
};

test('a service joins a transaction that is already open', async () => {
  const { id } = await seedEvent();
  const before = await readTimeline();
  const event = {
    date: null,
    endDate: null,
    subcategory: null,
    text: 'Undone',
    links: [],
    x: null,
    y: null,
    mapImage: null,
    topicIds: [],
  };
  await expect(
    prisma.$transaction(async (db) => {
      await createEvent({ db, actor, event });
      await updateEvent({
        db,
        actor,
        event: { id, version: 0, text: 'Undone' },
      });
      throw new Error('Something later failed');
    })
  ).rejects.toThrow('Something later failed');
  expect(await readTimeline()).toEqual(before);
});
