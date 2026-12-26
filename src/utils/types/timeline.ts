import { z } from 'zod';
import { HexColorSchema, type HexColor } from './colors';
import { type Prisma } from '@prisma/client';
import { type Replace } from '../utils';
import { type Annotation, annotationSchema } from './annotation';

const timelineCategories = [
  'Book of Mormon',
  'Book of Mormon Translation',
] as const;

export type TimelineCategoryName = string; //typeof timelineCategories[number];
export type TimelineSubcategory = 'Seer stone in a hat' | 'Two spectacles';
export const isTimelineCategory = (
  value: string
): value is TimelineCategoryName =>
  (timelineCategories as ReadonlyArray<string>).includes(value);

interface TimelineAttributes {
  pageId: string | null;
  color?: HexColor;
}

export const TimelineCategorySchemaBase = z.object({
  id: z.number(),
  name: z.string(),
  pageId: z.string().nullable(),
  color: z.string().nullable(),
  isDeleted: z.boolean().optional(),
  version: z.number(),
}) satisfies z.Schema<Omit<PrismaTimelineCategory, 'isDeleted' | 'items'>>;
export type TimelineCategorySchemaBase = z.infer<
  typeof TimelineCategorySchemaBase
>;

export const TimelineItemArgs = {
  include: { categories: true },
} satisfies Prisma.TimelineItemDefaultArgs;
export type PrismaTimelineItem = Prisma.TimelineItemGetPayload<
  typeof TimelineItemArgs
>;

/** How events look outside the database. The dates are explained in event-date.ts. */
export const RestorationTimelineItemSchema = z.object({
  id: z.number(),
  version: z.number(),
  date: z.string().nullable(),
  endDate: z.string().nullable(),
  /**
   * The stored moment, only for putting events in order. An estimated date can
   * hold a more exact day than `date` shows.
   */
  sortTime: z.number().nullable(),
  subcategory: z.string().nullable(),
  text: z.string(),
  links: z.array(annotationSchema),
  categories: z.array(TimelineCategorySchemaBase),
  x: z.number().nullable(),
  y: z.number().nullable(),
  mapImage: z.string().nullable(),
}) satisfies z.Schema<
  Omit<
    PrismaTimelineItem,
    'isDeleted' | 'type' | 'date' | 'endDate' | 'links' | 'categories'
  > & {
    date: string | null;
    endDate: string | null;
    links: Annotation[];
    categories: TimelineCategorySchemaBase[];
  }
>;
export type RestorationTimelineItem = z.infer<
  typeof RestorationTimelineItemSchema
>;

/** What people can set on an event. The service checks the dates and links. */
export const eventFieldsSchema = RestorationTimelineItemSchema.pick({
  date: true,
  endDate: true,
  subcategory: true,
  text: true,
  links: true,
  x: true,
  y: true,
  mapImage: true,
}).extend({ topicIds: z.array(z.number().int()) });
export type EventFields = z.infer<typeof eventFieldsSchema>;

/** Only the fields that change, and the version that the change is based on */
export const updateEventSchema = eventFieldsSchema.partial().extend({
  id: z.number().int(),
  version: z.number().int(),
});
export type UpdateEvent = z.infer<typeof updateEventSchema>;

export const TimelineCategoryArgs = {
  include: { items: TimelineItemArgs },
} satisfies Prisma.TimelineCategoryDefaultArgs;

export type PrismaTimelineCategory = Prisma.TimelineCategoryGetPayload<
  typeof TimelineCategoryArgs
>;

export const TimelineCategorySchema = TimelineCategorySchemaBase.extend({
  items: z.array(RestorationTimelineItemSchema),
  color: HexColorSchema,
}) satisfies z.Schema<
  Replace<
    Omit<PrismaTimelineCategory, 'isDeleted'>,
    'items',
    RestorationTimelineItem[]
  > &
    TimelineAttributes
>;

export type TimelineCategory = z.infer<typeof TimelineCategorySchema>;

/** What people can set on a topic */
export const topicFieldsSchema = TimelineCategorySchema.pick({
  name: true,
  pageId: true,
  color: true,
});
export type TopicFields = z.infer<typeof topicFieldsSchema>;

/** Only the fields that change, and the version that the change is based on */
export const updateTopicSchema = topicFieldsSchema.partial().extend({
  id: z.number().int(),
  version: z.number().int(),
});
export type UpdateTopic = z.infer<typeof updateTopicSchema>;
