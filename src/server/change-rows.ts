import { type Prisma } from '@prisma/client';
import { compareLines } from '~/utils/compare-lines';
import { describeDocument } from '~/utils/essay-document/describe-document';
import { essayDocumentSchema } from '~/utils/essay-document/schema';
import { formatEventDate, toEventDate } from '~/utils/event-date';
import { type CopyOf, type Entity, getChangedFields } from './change-copies';
import { parseLinks } from './dao/categoriesDAO';
import { type EssayViewer, whereCanSee } from './services/essay-access';

/** One value as people read it, before and after a change */
export interface ChangeRow {
  label: string;
  before: string | null;
  after: string | null;
}

export interface Names {
  topics: Map<number, string>;
  essays: Map<string, string>;
}

const describeStatus = (isDeleted: boolean) =>
  isDeleted ? 'Deleted' : 'Not deleted';

type Values = Record<string, string | null>;

export const describeEvent = (event: CopyOf<'event'>, names: Names): Values => {
  const { date, endDate, type, x, y, mapImage } = event;
  return {
    Text: event.text,
    Date: date && formatEventDate(toEventDate(new Date(date), type)),
    'End date': endDate && formatEventDate(toEventDate(new Date(endDate))),
    Subcategory: event.subcategory,
    Topics: event.topicIds
      .map((id) => names.topics.get(id) ?? `Topic ${id}`)
      .join('\n'),
    Links: parseLinks(event.links)
      .map(({ link, note }) => (note ? `${link}\n${note}` : link))
      .join('\n'),
    Location: x === null || y === null ? null : `${x}, ${y}`,
    Map: mapImage,
    Status: describeStatus(event.isDeleted),
  };
};

const describeTopic = (topic: CopyOf<'topic'>, names: Names): Values => ({
  Name: topic.name,
  Essay:
    topic.pageId &&
    (names.essays.get(topic.pageId) ?? 'An essay that you cannot open'),
  Color: topic.color,
  Status: describeStatus(topic.isDeleted),
});

const describeDetails = (details: CopyOf<'essayDetails'>): Values => ({
  Title: details.title,
  Description: details.description,
  Address: `/essays/${details.url}`,
  Status: describeStatus(details.isDeleted),
});

const compareValues = (before: Values | null, after: Values) =>
  Object.entries(after).flatMap(([label, value]): ChangeRow[] => {
    const row = {
      label,
      before: before?.[label] || null,
      after: value || null,
    };
    // Everything new was "Not deleted", which says nothing
    const isEmpty = !before && (label === 'Status' || row.after === null);
    return isEmpty || row.before === row.after ? [] : [row];
  });

const compareDocuments = (before: unknown, after: unknown, names: Names) => {
  const read = (document: unknown) =>
    describeDocument(essayDocumentSchema.parse(document ?? []), names.topics);
  return compareLines(read(before), read(after)).map((change) => ({
    label: 'Text',
    ...change,
  }));
};

/** What a change did, in words */
export const describeEntity = (entity: Entity, names: Names): ChangeRow[] => {
  switch (entity.type) {
    case 'event': {
      const { before, after } = entity;
      const rows = compareValues(
        before && describeEvent(before, names),
        describeEvent(after, names)
      );
      // An estimated date can hold a more exact day than it shows
      return rows.length || !getChangedFields(before, after).includes('date')
        ? rows
        : [{ label: 'Date', before: before?.date ?? null, after: after.date }];
    }
    case 'topic':
      return compareValues(
        entity.before && describeTopic(entity.before, names),
        describeTopic(entity.after, names)
      );
    case 'essayDetails':
      return compareValues(
        entity.before && describeDetails(entity.before),
        describeDetails(entity.after)
      );
    case 'essayDraft':
      return compareDocuments(entity.before?.draft, entity.after.draft, names);
    case 'essayPublished': {
      const show = (isPublished?: boolean) =>
        isPublished ? 'Readers can see it' : 'Readers cannot see it';
      const { before, after } = entity;
      return [
        ...compareValues(
          { Readers: show(before?.isPublished) },
          { Readers: show(after.isPublished) }
        ),
        ...compareDocuments(before?.published, after.published, names),
      ];
    }
  }
};

/** Every topic, and the essays that this person can see, also deleted ones */
export const getNames = async (
  tx: Prisma.TransactionClient,
  viewer: EssayViewer
): Promise<Names> => {
  const topics = await tx.timelineCategory.findMany({
    select: { id: true, name: true },
  });
  const essays = await tx.page.findMany({
    where: whereCanSee(viewer),
    select: { id: true, title: true },
  });
  return {
    topics: new Map(topics.map(({ id, name }) => [id, name])),
    essays: new Map(essays.map(({ id, title }) => [id, title])),
  };
};
