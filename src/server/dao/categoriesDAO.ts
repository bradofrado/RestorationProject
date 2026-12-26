import {
  type PrismaTimelineCategory,
  type PrismaTimelineItem,
  type RestorationTimelineItem,
  type TimelineCategory,
  TimelineCategoryArgs,
  TimelineCategorySchema,
  TimelineItemArgs,
} from '~/utils/types/timeline';
import { type Db } from '../db';
import { toEventDate } from '~/utils/event-date';
import { exclude, jsonParse } from '~/utils/utils';
import { TRPCError } from '@trpc/server';
import { type Annotation, annotationSchema } from '~/utils/types/annotation';
import z from 'zod';

export const getCategories = async (
  db: Db,
  includeDeleted = false
): Promise<TimelineCategory[]> => {
  const dbCategories: PrismaTimelineCategory[] =
    await db.timelineCategory.findMany({
      include: TimelineCategoryArgs.include,
      ...(!includeDeleted
        ? {
            where: {
              isDeleted: false,
            },
          }
        : undefined),
    });

  return dbCategories.map((category) =>
    translatePrismaToTimelineCategory(category, includeDeleted)
  );
};

export const getCategory = async ({ db, id }: { db: Db; id: number }) => {
  const dbCategory: PrismaTimelineCategory | null =
    await db.timelineCategory.findFirst({
      where: {
        id,
        isDeleted: false,
      },
      include: TimelineCategoryArgs.include,
    });
  if (dbCategory == null) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: `Invalid input ${id}`,
    });
  }

  return translatePrismaToTimelineCategory(dbCategory);
};

export const getTimelineItems = async (
  db: Db,
  ids: number[]
): Promise<RestorationTimelineItem[]> => {
  const dbItems: PrismaTimelineItem[] = await db.timelineItem.findMany({
    where: {
      id: { in: ids },
    },
    ...TimelineItemArgs,
  });

  return dbItems.map((item) => translatePrismaToTimelineItem(item));
};

/** Only pass `includeDeleted` for editors, since it shows deleted topics */
export const translatePrismaToTimelineItem = (
  { date, endDate, type, isDeleted: _, ...item }: PrismaTimelineItem,
  includeDeleted = false
): RestorationTimelineItem => ({
  ...item,
  date: date && toEventDate(date, type),
  endDate: endDate && toEventDate(endDate),
  sortTime: date && date.getTime(),
  links: parseLinks(item.links),
  categories: item.categories.filter((x) => includeDeleted || !x.isDeleted),
});

export const translatePrismaToTimelineCategory = (
  category: PrismaTimelineCategory,
  includeDeleted = false
): TimelineCategory => {
  const items = sortTimelineItems(
    category.items
      .filter((x) => !x.isDeleted)
      .map((x) => translatePrismaToTimelineItem(x, includeDeleted))
  );
  return TimelineCategorySchema.parse(
    includeDeleted
      ? { ...category, items }
      : exclude({ ...category, items }, 'isDeleted')
  );
};

export const parseLinks = (links: string): Annotation[] => {
  const result = jsonParse(z.array(annotationSchema)).safeParse(links);

  if (!result.success) {
    return links
      .split(',')
      .filter(Boolean)
      .map((link) => ({ link }));
  }

  return result.data;
};

const sortTimelineItems = (
  items: RestorationTimelineItem[]
): RestorationTimelineItem[] => {
  return items.slice().sort((a, b) => {
    if (a.sortTime === null) {
      return -1;
    }

    if (b.sortTime === null) {
      return 1;
    }

    return a.sortTime - b.sortTime;
  });
};
