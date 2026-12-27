import { type TimelineDateType } from '@prisma/client';
import { formatEventDate, getYear, toEventDate } from '~/utils/event-date';
import { type PublicEvent, type TopicCount } from '~/utils/events';
import { countTopics } from '~/utils/get-events';
import { getSource } from '~/utils/sources';
import { type TimelineEntry } from '~/utils/timeline-opening';
import { type Db } from '../db';
import { parseLinks } from './categoriesDAO';

interface EntryRow {
  id: number;
  date: Date;
  type: TimelineDateType;
  topicIds: number[];
}

export interface TimelineOverview {
  /** Every dated event in order, without its text and sources */
  entries: TimelineEntry[];
  topics: TopicCount[];
  /** Published essays, which topics can link to */
  essays: { id: string; title: string; url: string }[];
}

/**
 * Everything around the events of the timeline. The three queries run at the
 * same time, so that this takes one trip to the database.
 */
export const getTimelineOverview = async (
  db: Db
): Promise<TimelineOverview> => {
  const [rows, topics, essays] = await Promise.all([
    // Prisma would load the topics of the events with two more queries
    db.$queryRaw<EntryRow[]>`
      SELECT i."id", i."date", i."type"::text AS "type",
        array_agg(t."id" ORDER BY t."id") AS "topicIds"
      FROM "TimelineItem" i
      JOIN "_CategoryItems" c ON c."B" = i."id"
      JOIN "TimelineCategory" t ON t."id" = c."A" AND NOT t."isDeleted"
      WHERE NOT i."isDeleted" AND i."date" IS NOT NULL
      GROUP BY i."id"
      ORDER BY i."date", i."id"`,
    db.timelineCategory.findMany({
      where: { isDeleted: false },
      select: { id: true, name: true, pageId: true },
    }),
    db.page.findMany({
      where: { isDeleted: false, isPublished: true },
      select: { id: true, title: true, url: true },
    }),
  ]);
  const entries = rows.map(({ id, date, type, topicIds }) => ({
    id,
    year: getYear(toEventDate(date, type)),
    topicIds,
  }));
  return { entries, topics: countTopics(topics, entries), essays };
};

/** The text and sources of these entries, in the same order */
export const getTimelineEvents = async (
  db: Db,
  { topics }: Pick<TimelineOverview, 'topics'>,
  entries: TimelineEntry[]
): Promise<PublicEvent[]> => {
  const items = await db.timelineItem.findMany({
    where: { id: { in: entries.map(({ id }) => id) }, isDeleted: false },
    select: {
      id: true,
      date: true,
      endDate: true,
      type: true,
      text: true,
      links: true,
    },
  });
  const itemsById = new Map(items.map((item) => [item.id, item]));
  const names = new Map(topics.map(({ id, name }) => [id, name]));

  return entries.flatMap(({ id, year, topicIds }) => {
    const item = itemsById.get(id);
    // Someone can delete an event between the two queries
    if (!item?.date) return [];
    return {
      id,
      year,
      date: formatEventDate(
        toEventDate(item.date, item.type),
        item.endDate && toEventDate(item.endDate)
      ),
      text: item.text,
      topics: topicIds.map((id) => ({
        id,
        name: names.get(id) ?? '',
      })),
      sources: parseLinks(item.links).map(getSource),
    };
  });
};
