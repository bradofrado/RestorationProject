import { type Prisma } from '@prisma/client';
import { translatePrismaToTimelineItem } from '~/server/dao/categoriesDAO';
import { type Db } from '~/server/db';
import {
  type RestorationTimelineItem,
  TimelineItemArgs,
} from '~/utils/types/timeline';
import { type Actor, requireEditor } from './actor';

export function translateTimelineItemToPrisma(
  input: RestorationTimelineItem
): Prisma.TimelineItemUncheckedCreateInput;
export function translateTimelineItemToPrisma(
  input: RestorationTimelineItem,
  update: true
): Prisma.TimelineItemUncheckedUpdateInput;
export function translateTimelineItemToPrisma(
  input: RestorationTimelineItem,
  update?: boolean
):
  | Prisma.TimelineItemUncheckedCreateInput
  | Prisma.TimelineItemUncheckedUpdateInput {
  return {
    date: input.date,
    endDate: input.endDate,
    text: input.text,
    links: JSON.stringify(input.links),
    subcategory: input.subcategory,
    categories: input.categories
      ? update
        ? { set: input.categories.map((x) => ({ id: x.id })) }
        : { connect: input.categories.map((x) => ({ id: x.id })) }
      : undefined,
    type: input.type,
    x: input.x,
    y: input.y,
    mapImage: input.mapImage,
  };
}

interface EventRequest {
  db: Db;
  actor: Actor;
}

export const createEvent = async ({
  db,
  actor,
  event,
}: EventRequest & { event: RestorationTimelineItem }) => {
  requireEditor(actor);
  const item = await db.timelineItem.create({
    data: translateTimelineItemToPrisma(event),
    ...TimelineItemArgs,
  });
  return translatePrismaToTimelineItem(item);
};

export const updateEvent = async ({
  db,
  actor,
  event,
}: EventRequest & { event: RestorationTimelineItem }) => {
  requireEditor(actor);
  const item = await db.timelineItem.update({
    data: translateTimelineItemToPrisma(event, true),
    where: { id: event.id },
    ...TimelineItemArgs,
  });
  return translatePrismaToTimelineItem(item);
};

export const deleteEvent = async ({
  db,
  actor,
  id,
}: EventRequest & { id: number }) => {
  requireEditor(actor);
  await db.timelineItem.update({ data: { isDeleted: true }, where: { id } });
};
