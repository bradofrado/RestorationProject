import { type Prisma } from '@prisma/client';
import { getDayRange, toEventDate } from '~/utils/event-date';
import {
  findSimilarities,
  type Similarity,
  type ComparedEvent,
  simplifyLink,
} from '~/utils/similar-events';
import { TimelineItemArgs } from '~/utils/types/timeline';
import { parseEntity } from '../change-copies';
import { type Db } from '../db';
import { parseLinks, translatePrismaToTimelineItem } from './categoriesDAO';

/** What Claude needs to know about an event */
const readEvents = async (db: Db, where: Prisma.TimelineItemWhereInput) => {
  const items = await db.timelineItem.findMany({
    where: { ...where, isDeleted: false },
    ...TimelineItemArgs,
    orderBy: [{ date: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
  });
  return items.map((item) => {
    const { id, version, date, endDate, text, subcategory, links, categories } =
      translatePrismaToTimelineItem(item);
    return {
      id,
      version,
      date,
      endDate,
      text,
      subcategory,
      topics: categories.map(({ id, name }) => ({ id, name })),
      links,
    };
  });
};
type FoundEvent = Awaited<ReturnType<typeof readEvents>>[number];

/** Leaves out the ones that do not exist or were deleted */
export const getEventsById = (db: Db, ids: number[]) =>
  readEvents(db, { id: { in: ids } });

export interface EventSearch {
  words?: string;
  topicId?: number;
  subcategory?: string;
  /** Dates such as 1830-04-06, 1830-04 or 1830 */
  from?: string;
  to?: string;
  link?: string;
}

const matches =
  ({ words, from, to, link }: EventSearch) =>
  ({ date, endDate, text, subcategory, topics, links }: FoundEvent) => {
    if (words) {
      const content = [
        text,
        subcategory,
        ...topics.map(({ name }) => name),
        ...links.map(({ note }) => note),
      ]
        .join(' ')
        .toLowerCase();
      const isMissing = (word: string) => !content.includes(word);
      if (words.toLowerCase().split(/\s+/).some(isMissing)) return false;
    }
    if (from || to) {
      if (!date) return false;
      // "1830" matches everything that may have happened that year
      const { first, last } = getDayRange(date, endDate);
      if (from && last < getDayRange(from).first) return false;
      if (to && first > getDayRange(to).last) return false;
    }
    return (
      !link ||
      links.some((x) => simplifyLink(x.link).includes(simplifyLink(link)))
    );
  };

/** Oldest first */
export const searchEvents = async (
  db: Db,
  search: EventSearch,
  { limit, offset }: { limit: number; offset: number }
) => {
  const { topicId, subcategory } = search;
  const events = await readEvents(db, {
    ...(topicId !== undefined && {
      categories: { some: { id: topicId, isDeleted: false } },
    }),
    ...(subcategory && {
      subcategory: { equals: subcategory, mode: 'insensitive' },
    }),
  });
  const found = events.filter(matches(search));
  const end = offset + limit;
  return {
    total: found.length,
    events: found.slice(offset, end),
    nextOffset: end < found.length ? end : undefined,
  };
};

/** Topics with their subcategories, and how many events each one has */
export const listTopics = async (db: Db) => {
  const topics = await db.timelineCategory.findMany({
    where: { isDeleted: false },
    select: {
      id: true,
      name: true,
      items: { where: { isDeleted: false }, select: { subcategory: true } },
    },
    orderBy: { name: 'asc' },
  });
  return topics.map(({ id, name, items }) => {
    const counts = new Map<string, number>();
    for (const { subcategory } of items) {
      if (!subcategory) continue;
      counts.set(subcategory, (counts.get(subcategory) ?? 0) + 1);
    }
    return {
      id,
      name,
      eventCount: items.length,
      subcategories: Array.from(counts, ([name, eventCount]) => ({
        name,
        eventCount,
      })).sort((a, b) => a.name.localeCompare(b.name, 'en')),
    };
  });
};

export interface LikelyDuplicate {
  /** A number for an event, and text for one that waits for review */
  id: number | string;
  isSuggestion: boolean;
  date: string | null;
  endDate: string | null;
  text: string;
  links: string[];
  because: Similarity[];
  /** Who suggested it */
  authorId?: string | null;
}

const readSuggestedEvents = async (db: Db) => {
  const entries = await db.changeEntry.findMany({
    where: {
      entityType: 'event',
      entityId: null,
      change: { status: 'PENDING' },
    },
    select: {
      id: true,
      entityType: true,
      before: true,
      after: true,
      change: { select: { authorId: true } },
    },
  });
  return entries.flatMap((entry) => {
    const { type, after } = parseEntity(entry);
    if (type !== 'event') return [];
    return {
      id: entry.id,
      isSuggestion: true,
      authorId: entry.change.authorId,
      date: after.date && toEventDate(new Date(after.date), after.type),
      endDate: after.endDate && toEventDate(new Date(after.endDate)),
      text: after.text,
      links: parseLinks(after.links).map(({ link }) => link),
    };
  });
};

/** For each event, the stored and suggested ones that may be the same */
export const findLikelyDuplicates = async (
  db: Db,
  events: ComparedEvent[]
): Promise<LikelyDuplicate[][]> => {
  const stored = (await readEvents(db, {})).map(
    ({ id, date, endDate, text, links }) => ({
      id,
      isSuggestion: false,
      date,
      endDate,
      text,
      links: links.map(({ link }) => link),
    })
  );
  const others = [...stored, ...(await readSuggestedEvents(db))];
  return events.map((event) =>
    others
      .map((other) => ({ ...other, because: findSimilarities(event, other) }))
      .filter(({ because }) => because.length)
      // The ones that are alike in both ways come first
      .sort((a, b) => b.because.length - a.because.length)
  );
};
