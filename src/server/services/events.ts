import { type Prisma } from '@prisma/client';
import { translatePrismaToTimelineItem } from '~/server/dao/categoriesDAO';
import { recordChange } from '~/server/changes';
import { type Db } from '~/server/db';
import { isWebLink } from '~/utils/essay-document/schema';
import {
  getDateType,
  isEventDate,
  toEventDate,
  toStoredDate,
} from '~/utils/event-date';
import {
  type EventFields,
  type UpdateEvent,
  type PrismaTimelineItem,
  TimelineItemArgs,
} from '~/utils/types/timeline';
import { type Actor, requireEditor } from './actor';
import { ServiceError } from './error';

interface EventRequest {
  db: Db;
  actor: Actor;
}

const createNotFound = () =>
  new ServiceError('NOT_FOUND', 'This event does not exist or was deleted');

const checkDates = ({
  date,
  endDate,
}: Pick<EventFields, 'date' | 'endDate'>) => {
  const wrong = [date, endDate].find((x) => x !== null && !isEventDate(x));
  if (wrong != null) {
    throw new ServiceError(
      'BAD_REQUEST',
      `"${wrong}" is not a date such as 1830-04-06, 1830-04 or 1830`
    );
  }
  if (endDate === null) return;
  if (
    date === null ||
    getDateType(date) !== 'EXACT' ||
    getDateType(endDate) !== 'EXACT'
  ) {
    throw new ServiceError(
      'BAD_REQUEST',
      'An event can only have an end date when both dates are exact'
    );
  }
  if (endDate < date) {
    throw new ServiceError(
      'BAD_REQUEST',
      'The end date cannot be before the date'
    );
  }
};

const checkLinks = (links: EventFields['links']) => {
  const wrong = links.find(({ link }) => !isWebLink(link));
  if (wrong) {
    throw new ServiceError(
      'BAD_REQUEST',
      `The link "${wrong.link}" must start with https:// or http://`
    );
  }
};

const checkTopics = async (db: Db, topicIds: number[]) => {
  const topics = await db.timelineCategory.findMany({
    where: { id: { in: topicIds } },
    select: { id: true },
  });
  const missing = topicIds.find((id) => !topics.some((x) => x.id === id));
  if (missing !== undefined) {
    throw new ServiceError('BAD_REQUEST', `There is no topic ${missing}`);
  }
};

/** The dates as they are stored now, written the way people send them */
const readDates = ({
  date,
  endDate,
  type,
}: Pick<PrismaTimelineItem, 'date' | 'endDate' | 'type'>) => ({
  date: date && toEventDate(date, type),
  endDate: endDate && toEventDate(endDate),
});

const storeDate = (date: string | null) => ({
  date: date && toStoredDate(date),
  type: getDateType(date),
});
const storeEndDate = (endDate: string | null) => ({
  endDate: endDate && toStoredDate(endDate),
});

export const createEvent = async ({
  db,
  actor,
  event,
}: EventRequest & { event: EventFields }) => {
  requireEditor(actor);
  checkDates(event);
  checkLinks(event.links);

  const { date, endDate, links, topicIds, ...rest } = event;
  const options = { db, action: 'event.create' };
  const { result } = await recordChange(actor, options, async (scope) => {
    const { tx } = scope;
    await checkTopics(tx, topicIds);
    const item = await tx.timelineItem.create({
      data: {
        ...rest,
        ...storeDate(date),
        ...storeEndDate(endDate),
        links: JSON.stringify(links),
        categories: { connect: topicIds.map((id) => ({ id })) },
      },
      ...TimelineItemArgs,
    });
    scope.trackNew('event', item.id);
    return translatePrismaToTimelineItem(item, true);
  });
  return result;
};

/** Changes only the given fields, unless someone changed the event since */
export const updateEvent = async ({
  db,
  actor,
  event,
}: EventRequest & { event: UpdateEvent }) => {
  requireEditor(actor);
  const { id, version, date, endDate, links, topicIds, ...rest } = event;
  // Only when they change, so that an old bad link does not block other edits
  if (links) checkLinks(links);

  const options = { db, action: 'event.update' };
  const { result } = await recordChange(actor, options, async (scope) => {
    const { tx } = scope;
    await scope.track('event', id);
    const stored = await tx.timelineItem.findFirst({
      where: { id, isDeleted: false },
    });
    if (!stored) throw createNotFound();
    if (topicIds) await checkTopics(tx, topicIds);

    // A date that stays the same is not written again, because an estimated
    // one can hold a more exact day than its text shows
    const oldDates = readDates(stored);
    const dates = {
      date: date === undefined ? oldDates.date : date,
      endDate: endDate === undefined ? oldDates.endDate : endDate,
    };
    const isDateChanged = dates.date !== oldDates.date;
    const isEndDateChanged = dates.endDate !== oldDates.endDate;
    if (isDateChanged || isEndDateChanged) checkDates(dates);

    const data: Prisma.TimelineItemUpdateManyMutationInput = {
      ...rest,
      ...(isDateChanged && storeDate(dates.date)),
      ...(isEndDateChanged && storeEndDate(dates.endDate)),
      ...(links && { links: JSON.stringify(links) }),
      version: { increment: 1 },
    };
    const { count } = await tx.timelineItem.updateMany({
      where: { id, version, isDeleted: false },
      data,
    });
    if (!count) {
      throw new ServiceError(
        'CONFLICT',
        'Someone else changed this event. Copy anything you need, then reload the page to see their version'
      );
    }

    const item = await tx.timelineItem.update({
      where: { id },
      data: {
        categories: topicIds && { set: topicIds.map((id) => ({ id })) },
      },
      ...TimelineItemArgs,
    });
    return translatePrismaToTimelineItem(item, true);
  });
  return result;
};

export const deleteEvent = async ({
  db,
  actor,
  id,
}: EventRequest & { id: number }) => {
  requireEditor(actor);
  await recordChange(actor, { db, action: 'event.delete' }, async (scope) => {
    await scope.track('event', id);
    const { count } = await scope.tx.timelineItem.updateMany({
      where: { id, isDeleted: false },
      data: { isDeleted: true, version: { increment: 1 } },
    });
    if (!count) throw createNotFound();
  });
};
