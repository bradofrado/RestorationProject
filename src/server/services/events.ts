import { type Prisma } from '@prisma/client';
import {
  parseLinks,
  translatePrismaToTimelineItem,
} from '~/server/dao/categoriesDAO';
import {
  type ChangeScope,
  type Evidence,
  recordChange,
} from '~/server/changes';
import {
  findLikelyDuplicates,
  type LikelyDuplicate,
} from '~/server/dao/eventDAO';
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
import { isTypoFix } from '~/utils/typo-fix';
import { type Actor, mustSuggest, requireEditor } from './actor';
import { ServiceError } from './error';

interface EventRequest {
  db: Db;
  actor: Actor;
}

interface BatchRequest extends EventRequest {
  reason?: string;
  /**
   * Sends it for review instead of changing anything. This always happens for
   * people who are not editors.
   */
  isSuggestion?: boolean;
}

type Quotes = Evidence['quotes'];
type Links = EventFields['links'];

const createNotFound = () =>
  new ServiceError('NOT_FOUND', 'This event does not exist or was deleted');

/** Says which item of a batch is refused. The whole batch is, then. */
const forEachItem = async <T, R>(
  name: string,
  items: T[],
  run: (item: T, index: number) => R | Promise<R>
) => {
  const results: R[] = [];
  for (const [i, item] of items.entries()) {
    try {
      results.push(await run(item, i));
    } catch (error) {
      if (!(error instanceof ServiceError)) throw error;
      const { code, message, path } = error;
      throw new ServiceError(code, message, [name, i, ...path]);
    }
  }
  return results;
};

/** Only one of a batch, for the website, which has no use for the path */
const takeOne = <T>([item]: T[]): T => {
  if (item === undefined) throw new Error('The batch was empty');
  return item;
};

export const checkDates = ({
  date,
  endDate,
}: Pick<EventFields, 'date' | 'endDate'>) => {
  for (const [field, value] of Object.entries({ date, endDate })) {
    if (value !== null && !isEventDate(value)) {
      throw new ServiceError(
        'BAD_REQUEST',
        `"${value}" is not a date such as 1830-04-06, 1830-04 or 1830`,
        [field]
      );
    }
  }
  if (endDate === null) return;
  if (
    date === null ||
    getDateType(date) !== 'EXACT' ||
    getDateType(endDate) !== 'EXACT'
  ) {
    throw new ServiceError(
      'BAD_REQUEST',
      'An event can only have an end date when both dates are exact',
      ['endDate']
    );
  }
  if (endDate < date) {
    throw new ServiceError(
      'BAD_REQUEST',
      'The end date cannot be before the date',
      ['endDate']
    );
  }
};

export const checkLinks = (links: Links) => {
  links.forEach(({ link }, i) => {
    if (isWebLink(link)) return;
    throw new ServiceError(
      'BAD_REQUEST',
      `The link "${link}" must start with https:// or http://`,
      ['links', i, 'link']
    );
  });
};

/** The website shows editors which topics are deleted. Claude cannot see them. */
const isHiddenFrom = ({ via }: Actor, topic: { isDeleted: boolean }) =>
  via === 'MCP' && topic.isDeleted;

const checkTopics = async (db: Db, actor: Actor, topicIds: number[]) => {
  const topics = await db.timelineCategory.findMany({
    where: { id: { in: topicIds } },
    select: { id: true, isDeleted: true },
  });
  const wrong = topicIds.find(
    (id) => !topics.some((x) => x.id === id && !isHiddenFrom(actor, x))
  );
  if (wrong !== undefined) {
    throw new ServiceError('BAD_REQUEST', `There is no topic ${wrong}`, [
      'topicIds',
    ]);
  }
};

/**
 * Claude can invent a citation, so it has to copy the passage from the source.
 * People on the website are not asked for one.
 */
const checkQuotes = (
  { via }: Actor,
  quotes: Quotes,
  {
    links,
    oldLinks = [],
    isClaimChanged,
  }: { links: Links; oldLinks?: Links; isClaimChanged: boolean }
) => {
  if (via !== 'MCP') return;
  const has = (list: { link: string }[], link: string) =>
    list.some((x) => x.link === link);

  quotes.forEach(({ link, quote }, i) => {
    if (!quote.trim()) {
      throw new ServiceError('BAD_REQUEST', 'The quote is empty', [
        'quotes',
        i,
      ]);
    }
    if (!has(links, link)) {
      throw new ServiceError(
        'BAD_REQUEST',
        `The quote is from "${link}", which is not one of the event's links`,
        ['quotes', i, 'link']
      );
    }
  });
  links.forEach(({ link }, i) => {
    if (has(oldLinks, link) || has(quotes, link)) return;
    throw new ServiceError(
      'BAD_REQUEST',
      `The link "${link}" needs a quote: the passage, copied exactly, that supports the event`,
      ['links', i]
    );
  });
  if (isClaimChanged && !quotes.length) {
    throw new ServiceError(
      'BAD_REQUEST',
      'A changed date or text needs a quote from one of the links that supports it. Only fixing typos does not: letters, capitals and punctuation, and not other words or numbers',
      ['quotes']
    );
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

interface NewEvent extends EventFields {
  quotes?: Quotes;
}

export const addEvent = async (
  scope: ChangeScope,
  actor: Actor,
  { quotes, date, endDate, links, topicIds, ...rest }: NewEvent,
  notDuplicatesOf: LikelyDuplicate[] = []
) => {
  const { tx } = scope;
  await checkTopics(tx, actor, topicIds);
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
  if (quotes) {
    scope.addEvidence('event', item.id, {
      quotes,
      ...(notDuplicatesOf.length && {
        notDuplicatesOf: notDuplicatesOf.map(({ id }) => id),
      }),
    });
  }
  return translatePrismaToTimelineItem(item, true);
};

/** Only admins and its author can read a suggestion before it is approved */
const hideFrom = (
  { userId, role }: Actor,
  { authorId, ...duplicate }: LikelyDuplicate
): FoundDuplicate => {
  const { id, isSuggestion, because } = duplicate;
  return !isSuggestion || role === 'admin' || authorId === userId
    ? duplicate
    : { id, isSuggestion, because };
};
/** Without the text when someone else suggested it */
export type FoundDuplicate = Pick<
  LikelyDuplicate,
  'id' | 'isSuggestion' | 'because'
> &
  Partial<Omit<LikelyDuplicate, 'authorId'>>;

/**
 * Adds all of the events as one change, or none of them. With
 * `notDuplicatesOf`, it looks for events that may already be there, and returns
 * those that are not in that list instead of adding anything.
 */
export const createEvents = async ({
  db,
  actor,
  events,
  notDuplicatesOf,
  isSuggestion: isAsked,
  ...options
}: BatchRequest & {
  events: NewEvent[];
  notDuplicatesOf?: LikelyDuplicate['id'][];
}) => {
  const isSuggestion = isAsked || mustSuggest(actor);
  await forEachItem('events', events, (event) => {
    const { links, quotes = [] } = event;
    checkDates(event);
    checkLinks(links);
    if ((isSuggestion || actor.via === 'MCP') && !links.length) {
      throw new ServiceError('BAD_REQUEST', 'An event needs a link', ['links']);
    }
    checkQuotes(actor, quotes, { links, isClaimChanged: true });
  });

  const similar =
    notDuplicatesOf &&
    (await findLikelyDuplicates(
      db,
      events.map((event) => ({
        ...event,
        links: event.links.map(({ link }) => link),
      }))
    ));
  const duplicates = similar?.map((list) =>
    list.filter(({ id }) => !notDuplicatesOf?.includes(id))
  );
  if (duplicates?.some((list) => list.length)) {
    return {
      duplicates: duplicates.map((list) =>
        list.map((duplicate) => hideFrom(actor, duplicate))
      ),
    };
  }

  const { result, changeId } = await recordChange(
    actor,
    { db, action: 'event.create', isSuggestion, ...options },
    (scope) =>
      forEachItem('events', events, (event, i) =>
        addEvent(scope, actor, event, similar?.[i])
      )
  );
  return { events: result, changeId, isSuggestion };
};

/** For the editor on the website, which shows the stored event */
export const createEvent = async ({
  event,
  ...request
}: EventRequest & { event: EventFields }) => {
  requireEditor(request.actor);
  const { events = [] } = await createEvents({ ...request, events: [event] });
  return takeOne(events);
};

interface ChangedEvent extends UpdateEvent {
  quotes?: Quotes;
}

/** Track the event before this */
export const changeEvent = async (
  scope: ChangeScope,
  actor: Actor,
  event: ChangedEvent
) => {
  const {
    id,
    version,
    date,
    endDate,
    links,
    topicIds,
    quotes = [],
    ...rest
  } = event;
  const { tx } = scope;
  // Only when they change, so that an old bad link does not block other edits
  if (links) checkLinks(links);

  const stored = await tx.timelineItem.findFirst({
    where: { id, isDeleted: false },
    ...TimelineItemArgs,
  });
  if (!stored) throw createNotFound();
  if (topicIds) await checkTopics(tx, actor, topicIds);
  // Claude would otherwise remove topics that it does not know about
  const hiddenTopics = stored.categories.filter((x) => isHiddenFrom(actor, x));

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

  const oldLinks = parseLinks(stored.links);
  // Fixing a typo does not change what the event says
  const isTextChanged =
    rest.text !== undefined && !isTypoFix(stored.text, rest.text);
  checkQuotes(actor, quotes, {
    links: links ?? oldLinks,
    oldLinks,
    isClaimChanged: isDateChanged || isEndDateChanged || isTextChanged,
  });
  if (quotes.length) scope.addEvidence('event', id, { quotes });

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
      actor.via === 'MCP'
        ? `Someone else changed this event. Its version is now ${stored.version}. Read it again before you change it`
        : 'Someone else changed this event. Copy anything you need, then reload the page to see their version'
    );
  }

  const item = await tx.timelineItem.update({
    where: { id },
    data: {
      categories: topicIds && {
        set: [...topicIds, ...hiddenTopics.map(({ id }) => id)].map((id) => ({
          id,
        })),
      },
    },
    ...TimelineItemArgs,
  });
  return translatePrismaToTimelineItem(item, true);
};

/** Track the event before this */
export const removeEvent = async ({ tx }: ChangeScope, id: number) => {
  const { count } = await tx.timelineItem.updateMany({
    where: { id, isDeleted: false },
    data: { isDeleted: true, version: { increment: 1 } },
  });
  if (!count) throw createNotFound();
};

/** Refuses the same event twice, and locks them all in the same order */
const trackEvents = async (scope: ChangeScope, name: string, ids: number[]) => {
  await forEachItem(name, ids, (id, i) => {
    if (ids.indexOf(id) !== i) {
      throw new ServiceError('BAD_REQUEST', 'This event is in the list twice');
    }
  });
  // Otherwise two batches could wait for each other forever
  for (const id of ids.slice().sort((a, b) => a - b)) {
    await scope.track('event', id);
  }
};

/**
 * Changes only the given fields, unless someone changed one of the events
 * since. All of it is one change, or nothing is changed.
 */
export const updateEvents = async ({
  db,
  actor,
  events,
  isSuggestion: isAsked,
  ...options
}: BatchRequest & { events: ChangedEvent[] }) => {
  const isSuggestion = isAsked || mustSuggest(actor);
  const { result, changeId } = await recordChange(
    actor,
    { db, action: 'event.update', isSuggestion, ...options },
    async (scope) => {
      const ids = events.map(({ id }) => id);
      await trackEvents(scope, 'events', ids);
      return await forEachItem('events', events, (event) =>
        changeEvent(scope, actor, event)
      );
    }
  );
  return { events: result, changeId, isSuggestion };
};

export const updateEvent = async ({
  event,
  ...request
}: EventRequest & { event: UpdateEvent }) => {
  requireEditor(request.actor);
  return takeOne((await updateEvents({ ...request, events: [event] })).events);
};

/** Deletes all of the events as one change, or none of them */
export const deleteEvents = async ({
  db,
  actor,
  ids,
  isSuggestion: isAsked,
  ...options
}: BatchRequest & { ids: number[] }) => {
  const isSuggestion = isAsked || mustSuggest(actor);
  const { changeId } = await recordChange(
    actor,
    { db, action: 'event.delete', isSuggestion, ...options },
    async (scope) => {
      await trackEvents(scope, 'ids', ids);
      await forEachItem('ids', ids, (id) => removeEvent(scope, id));
    }
  );
  return { changeId, isSuggestion };
};

export const deleteEvent = async ({
  id,
  ...request
}: EventRequest & { id: number }) => {
  requireEditor(request.actor);
  await deleteEvents({ ...request, ids: [id] });
};
