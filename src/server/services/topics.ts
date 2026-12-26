import { translatePrismaToTimelineCategory } from '~/server/dao/categoriesDAO';
import { type Db } from '~/server/db';
import {
  type TimelineCategory,
  TimelineCategoryArgs,
} from '~/utils/types/timeline';
import { type Actor, requireEditor } from './actor';
import { translateTimelineItemToPrisma } from './events';

interface TopicRequest {
  db: Db;
  actor: Actor;
}

export const createTopic = async ({
  db,
  actor,
  topic,
}: TopicRequest & { topic: TimelineCategory }) => {
  requireEditor(actor);
  const category = await db.timelineCategory.create({
    data: {
      name: topic.name,
      pageId: topic.pageId,
      color: topic.color,
      items: {
        create: topic.items.map((x) => translateTimelineItemToPrisma(x)),
      },
    },
    ...TimelineCategoryArgs,
  });
  return translatePrismaToTimelineCategory(category);
};

export const updateTopic = async ({
  db,
  actor,
  topic,
}: TopicRequest & { topic: TimelineCategory }) => {
  requireEditor(actor);
  const category = await db.timelineCategory.update({
    data: {
      name: topic.name,
      page: {
        connect: topic.pageId ? { id: topic.pageId } : undefined,
        disconnect: topic.pageId == null ? true : undefined,
      },
      color: topic.color,
    },
    where: { id: topic.id },
    ...TimelineCategoryArgs,
  });
  return translatePrismaToTimelineCategory(category);
};

/** Deletes a topic, or brings it back */
export const setTopicDeleted = async ({
  db,
  actor,
  id,
  isDeleted,
}: TopicRequest & { id: number; isDeleted: boolean }) => {
  requireEditor(actor);
  await db.timelineCategory.update({ data: { isDeleted }, where: { id } });
};
