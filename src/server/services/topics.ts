import { translatePrismaToTimelineCategory } from '~/server/dao/categoriesDAO';
import { recordChange } from '~/server/changes';
import { type Db } from '~/server/db';
import {
  type TopicFields,
  type UpdateTopic,
  TimelineCategoryArgs,
} from '~/utils/types/timeline';
import { type Actor, requireEditor } from './actor';
import { isPrismaError, ServiceError } from './error';

interface TopicRequest {
  db: Db;
  actor: Actor;
}

const createNotFound = () =>
  new ServiceError('NOT_FOUND', 'This topic does not exist');

export const rejectUsedName = (error: unknown): never => {
  throw isPrismaError(error, 'P2002')
    ? new ServiceError(
        'BAD_REQUEST',
        'Another topic, maybe a deleted one, already has this name'
      )
    : error;
};

const checkPage = async (db: Db, pageId: string | null | undefined) => {
  if (pageId == null) return;
  const page = await db.page.findUnique({
    where: { id: pageId },
    select: { id: true },
  });
  if (!page) throw new ServiceError('BAD_REQUEST', 'There is no such essay');
};

export const createTopic = async ({
  db,
  actor,
  topic,
  reason,
}: TopicRequest & { topic: TopicFields; reason?: string }) => {
  requireEditor(actor);
  const options = { db, action: 'topic.create', reason };
  const { result, changeId } = await recordChange(
    actor,
    options,
    async (scope) => {
      const { tx } = scope;
      await checkPage(tx, topic.pageId);
      const category = await tx.timelineCategory
        .create({ data: topic, ...TimelineCategoryArgs })
        .catch(rejectUsedName);
      scope.trackNew('topic', category.id);
      return translatePrismaToTimelineCategory(category, true);
    }
  );
  return { topic: result, changeId };
};

/** Changes only the given fields, unless someone changed the topic since */
export const updateTopic = async ({
  db,
  actor,
  topic: { id, version, ...fields },
}: TopicRequest & { topic: UpdateTopic }) => {
  requireEditor(actor);
  const options = { db, action: 'topic.update' };
  const { result } = await recordChange(actor, options, async (scope) => {
    const { tx } = scope;
    await scope.track('topic', id);
    await checkPage(tx, fields.pageId);
    const { count } = await tx.timelineCategory
      .updateMany({
        where: { id, version },
        data: { ...fields, version: { increment: 1 } },
      })
      .catch(rejectUsedName);

    const category = await tx.timelineCategory.findUnique({
      where: { id },
      ...TimelineCategoryArgs,
    });
    if (!category) throw createNotFound();
    if (!count) {
      throw new ServiceError(
        'CONFLICT',
        'Someone else changed this topic. Copy anything you need, then reload the page to see their version'
      );
    }
    return translatePrismaToTimelineCategory(category, true);
  });
  return result;
};

/** Deletes a topic, or brings it back */
export const setTopicDeleted = async ({
  db,
  actor,
  id,
  isDeleted,
}: TopicRequest & { id: number; isDeleted: boolean }) => {
  requireEditor(actor);
  const action = isDeleted ? 'topic.delete' : 'topic.restore';
  await recordChange(actor, { db, action }, async (scope) => {
    await scope.track('topic', id);
    const { count } = await scope.tx.timelineCategory.updateMany({
      where: { id },
      data: { isDeleted, version: { increment: 1 } },
    });
    if (!count) throw createNotFound();
  });
};
