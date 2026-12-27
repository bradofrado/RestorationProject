import { isDeepStrictEqual } from 'node:util';
import { type Prisma } from '@prisma/client';
import { z } from 'zod';

/**
 * The change log keeps full copies of an event, topic or essay as it was stored
 * before and after a change. `v` is the version of the format. The `version`
 * and `revision` columns are left out, because they go up with every change and
 * are never put back.
 */
const COPY_VERSION = 1;

const copy = <T extends z.ZodRawShape>(fields: T) =>
  z.object({ v: z.literal(COPY_VERSION), ...fields });

const copySchemas = {
  event: copy({
    // The stored moments, which can be more exact than what the site shows
    date: z.string().nullable(),
    endDate: z.string().nullable(),
    type: z.enum(['EXACT', 'ESTIMATE_MONTH', 'ESTIMATE_YEAR']),
    text: z.string(),
    subcategory: z.string().nullable(),
    links: z.string(),
    x: z.number().nullable(),
    y: z.number().nullable(),
    mapImage: z.string().nullable(),
    topicIds: z.array(z.number()),
    isDeleted: z.boolean(),
  }),
  topic: copy({
    name: z.string(),
    pageId: z.string().nullable(),
    color: z.string().nullable(),
    isDeleted: z.boolean(),
  }),
  essayDetails: copy({
    title: z.string(),
    description: z.string(),
    url: z.string(),
    isDeleted: z.boolean(),
  }),
  essayDraft: copy({ draft: z.custom<Prisma.JsonValue>() }),
  essayPublished: copy({
    published: z.custom<Prisma.JsonValue>(),
    isPublished: z.boolean(),
  }),
};

export type EntityType = keyof typeof copySchemas;
export type CopyOf<T extends EntityType> = z.infer<(typeof copySchemas)[T]>;
/** A copy together with what it is a copy of */
export type Entity = {
  [T in EntityType]: { type: T; before: CopyOf<T> | null; after: CopyOf<T> };
}[EntityType];

export const isEntityType = (type: string): type is EntityType =>
  type in copySchemas;

export const ESSAY_TYPES: EntityType[] = [
  'essayDetails',
  'essayDraft',
  'essayPublished',
];
export const isEssayType = (type: string) =>
  (ESSAY_TYPES as string[]).includes(type);

/** Reads the copies of an entry in the change log */
export const parseEntity = (entry: {
  entityType: string;
  before: unknown;
  after: unknown;
}): Entity => {
  if (!isEntityType(entry.entityType)) {
    throw new Error(`Unknown type in the change log: ${entry.entityType}`);
  }
  const schema = copySchemas[entry.entityType];
  return {
    type: entry.entityType,
    before: entry.before === null ? null : schema.parse(entry.before),
    after: schema.parse(entry.after),
  } as Entity;
};

/** The fields that differ, which is all of them for something new */
export const getChangedFields = (
  before: object | null,
  after: object
): string[] =>
  Object.entries(after)
    .filter(
      ([field, value]) =>
        field !== 'v' &&
        !(
          before &&
          isDeepStrictEqual(before[field as keyof typeof before], value)
        )
    )
    .map(([field]) => field);

/**
 * Stops others from changing it until the transaction ends. Otherwise the copy
 * from before a change could miss what someone else saved at the same moment.
 */
const lock = async (
  tx: Prisma.TransactionClient,
  type: EntityType,
  id: string
) => {
  switch (type) {
    case 'event':
      await tx.$queryRaw`SELECT 1 FROM "TimelineItem" WHERE "id" = ${Number(
        id
      )} FOR UPDATE`;
      return;
    case 'topic':
      await tx.$queryRaw`SELECT 1 FROM "TimelineCategory" WHERE "id" = ${Number(
        id
      )} FOR UPDATE`;
      return;
    default:
      await tx.$queryRaw`SELECT 1 FROM "Page" WHERE "id" = ${id} FOR UPDATE`;
      if (type === 'essayDetails') return;
      await tx.$queryRaw`SELECT 1 FROM "EssayDocument" WHERE "pageId" = ${id} FOR UPDATE`;
  }
};

const readCopy = async (
  tx: Prisma.TransactionClient,
  type: EntityType,
  id: string
): Promise<object | null> => {
  switch (type) {
    case 'event': {
      const event = await tx.timelineItem.findUnique({
        where: { id: Number(id) },
        include: { categories: { select: { id: true } } },
      });
      if (!event) return null;
      const { id: _id, version: _version, categories, ...fields } = event;
      return {
        ...fields,
        date: event.date?.toISOString() ?? null,
        endDate: event.endDate?.toISOString() ?? null,
        topicIds: categories.map(({ id }) => id).sort((a, b) => a - b),
      };
    }
    case 'topic':
      return await tx.timelineCategory.findUnique({
        where: { id: Number(id) },
        select: { name: true, pageId: true, color: true, isDeleted: true },
      });
    case 'essayDetails':
      return await tx.page.findUnique({
        where: { id },
        select: { title: true, description: true, url: true, isDeleted: true },
      });
    case 'essayDraft':
      return await tx.essayDocument.findUnique({
        where: { pageId: id },
        select: { draft: true },
      });
    case 'essayPublished': {
      const page = await tx.page.findUnique({
        where: { id },
        select: {
          isPublished: true,
          document: { select: { published: true } },
        },
      });
      return (
        page && {
          isPublished: page.isPublished,
          // An essay that was never copied to the new editor has no document
          published: page.document?.published ?? null,
        }
      );
    }
  }
};

/** Null when it does not exist */
export const loadCopy = async <T extends EntityType>(
  tx: Prisma.TransactionClient,
  type: T,
  id: string,
  { isLocked = false } = {}
): Promise<CopyOf<T> | null> => {
  if (isLocked) await lock(tx, type, id);
  const fields = await readCopy(tx, type, id);
  return (
    fields &&
    (copySchemas[type].parse({ v: COPY_VERSION, ...fields }) as CopyOf<T>)
  );
};
