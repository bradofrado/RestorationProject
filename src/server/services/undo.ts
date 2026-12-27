import { isDeepStrictEqual } from 'node:util';
import { type Prisma } from '@prisma/client';
import {
  type Entity,
  getChangedFields,
  isEssayType,
  loadCopy,
  parseEntity,
} from '~/server/change-copies';
import { recordChange } from '~/server/changes';
import { type Db, inTransaction } from '~/server/db';
import { getAuthorName } from '~/utils/change-author';
import { essayDocumentSchema } from '~/utils/essay-document/schema';
import { type Actor, requireEditor } from './actor';
import { ServiceError } from './error';
import { requireEssayAccess } from './essay-access';
import { storeDraft } from './essay-drafts';
import { createConflict, createNotFound, rejectUsedUrl } from './essays';
import { rejectUsedName } from './topics';

const changeArgs = {
  include: {
    entries: { orderBy: { seq: 'asc' } },
    undoneBy: { select: { id: true } },
  },
} satisfies Prisma.ChangeDefaultArgs;

export type ChangeWithEntries = Prisma.ChangeGetPayload<typeof changeArgs>;

export const findChange = (
  db: Db,
  id: string,
  where: Prisma.ChangeWhereInput = {}
) =>
  db.change.findFirst({
    where: { id, status: 'APPLIED', AND: where },
    ...changeArgs,
  });

const laterChangeSelect = {
  id: true,
  summary: true,
  authorName: true,
  via: true,
  clientName: true,
  createdAt: true,
} satisfies Prisma.ChangeSelect;

type LaterChange = Prisma.ChangeGetPayload<{
  select: typeof laterChangeSelect;
}>;

export type UndoState =
  | { type: 'ready' }
  | { type: 'undone' }
  /** What readers see is only changed by publishing */
  | { type: 'never' }
  /** Something it touches changed since. Autosaves are not in the list. */
  | { type: 'blocked'; laterChanges: LaterChange[] };

const isSame =
  (current: Entity['after'], after: Entity['after']) => (field: string) =>
    isDeepStrictEqual(
      current[field as keyof typeof current],
      after[field as keyof typeof after]
    );

/** The later changes to the fields that this entry touched */
const findLaterChanges = async (
  tx: Prisma.TransactionClient,
  change: ChangeWithEntries,
  entry: ChangeWithEntries['entries'][number],
  fields: string[]
) => {
  const isNewEssay =
    entry.entityType === 'essayDetails' && entry.before === null;
  const later = await tx.changeEntry.findMany({
    where: {
      entityId: entry.entityId,
      entityType: isNewEssay
        ? { in: ['essayDetails', 'essayPublished'] }
        : entry.entityType,
      change: {
        id: { not: change.id },
        status: 'APPLIED',
        // A suggestion is sent long before it is applied
        appliedAt: { gte: change.appliedAt ?? change.createdAt },
      },
    },
    select: {
      entityType: true,
      // Drafts are long, and have only one field
      ...(entry.entityType !== 'essayDraft' && { before: true, after: true }),
      change: { select: laterChangeSelect },
    },
    orderBy: { change: { appliedAt: 'asc' } },
  });
  return later
    .filter(({ entityType, before, after }) => {
      if (entityType !== entry.entityType || after === undefined) return true;
      const { before: from, after: to } = parseEntity({
        entityType,
        before,
        after,
      });
      return getChangedFields(from, to).some((x) => fields.includes(x));
    })
    .map(({ change }) => change);
};

/** Whether a change can be undone now, and if not, why */
export const getUndoState = async (
  tx: Prisma.TransactionClient,
  change: ChangeWithEntries
): Promise<UndoState> => {
  if (change.undoneBy) return { type: 'undone' };
  if (change.entries.some((x) => x.entityType === 'essayPublished')) {
    return { type: 'never' };
  }

  let isBlocked = false;
  const laterChanges = new Map<string, LaterChange>();
  for (const entry of change.entries) {
    const { type, before, after } = parseEntity(entry);
    const id = entry.entityId ?? '';
    const current = await loadCopy(tx, type, id);
    const fields = getChangedFields(before, after);
    const isUnchanged = !!current && fields.every(isSame(current, after));
    // Undoing the creation of an essay would also hide what was published
    const isPublishedSince =
      type === 'essayDetails' &&
      !before &&
      !!(await loadCopy(tx, 'essayPublished', id))?.published;
    if (isUnchanged && !isPublishedSince) continue;

    isBlocked = true;
    for (const later of await findLaterChanges(tx, change, entry, fields)) {
      laterChanges.set(later.id, later);
    }
  }
  return isBlocked
    ? { type: 'blocked', laterChanges: Array.from(laterChanges.values()) }
    : { type: 'ready' };
};

const refuse = (state: Exclude<UndoState, { type: 'ready' }>) => {
  switch (state.type) {
    case 'undone':
      return new ServiceError('CONFLICT', 'This change was already undone');
    case 'never':
      return new ServiceError(
        'BAD_REQUEST',
        'Publishing cannot be undone. Restore the version you want, then publish it'
      );
    case 'blocked': {
      const list = state.laterChanges
        .map((change) => `${getAuthorName(change)} ${change.summary}`)
        .join('; ');
      return new ServiceError(
        'CONFLICT',
        list
          ? `This cannot be undone, because it was changed since: ${list}`
          : 'This cannot be undone, because it was changed since'
      );
    }
  }
};

/** Puts back the fields that the change touched, and leaves the others alone */
const putBack = async (
  tx: Prisma.TransactionClient,
  id: string,
  entity: Entity
) => {
  const fields = getChangedFields(entity.before, entity.after);
  const pick = <T extends object>(copy: T) =>
    Object.fromEntries(
      Object.entries(copy).filter(([field]) => fields.includes(field))
    ) as Partial<T>;

  switch (entity.type) {
    case 'event': {
      const { topicIds, date, endDate, ...rest } = entity.before
        ? pick(entity.before)
        : { isDeleted: true };
      await tx.timelineItem.update({
        where: { id: Number(id) },
        data: {
          ...rest,
          date: date && new Date(date),
          endDate: endDate && new Date(endDate),
          categories: topicIds && { set: topicIds.map((id) => ({ id })) },
          version: { increment: 1 },
        },
      });
      return;
    }
    case 'topic':
      await tx.timelineCategory
        .update({
          where: { id: Number(id) },
          data: {
            ...(entity.before ? pick(entity.before) : { isDeleted: true }),
            version: { increment: 1 },
          },
        })
        .catch(rejectUsedName);
      return;
    case 'essayDetails':
      await tx.page
        .update({
          where: { id },
          data: entity.before ? pick(entity.before) : { isDeleted: true },
        })
        .catch(rejectUsedUrl);
      return;
    case 'essayDraft': {
      const current = await tx.essayDocument.findFirst({
        where: { pageId: id, page: { isDeleted: false } },
      });
      if (!current) throw createNotFound();
      const draft = essayDocumentSchema.parse(entity.before?.draft ?? []);
      if (!(await storeDraft(tx, id, draft, current))) throw createConflict();
      return;
    }
    case 'essayPublished':
      throw new Error('Publishing cannot be undone');
  }
};

/** Editors undo changes to the timeline, and people with access to an essay its changes */
const requireMayUndo = async (
  db: Db,
  actor: Actor,
  change: ChangeWithEntries
) => {
  for (const { entityType, entityId } of change.entries) {
    if (!isEssayType(entityType)) requireEditor(actor);
    else {
      await requireEssayAccess(
        db,
        actor,
        entityId ?? '',
        entityType === 'essayDraft' ? 'canEdit' : 'canManage'
      );
    }
  }
};

/** Whether the website offers to undo it */
export const mayUndo = async (
  db: Db,
  actor: Actor,
  change: ChangeWithEntries
) => {
  try {
    await requireMayUndo(db, actor, change);
    return true;
  } catch (error) {
    if (error instanceof ServiceError) return false;
    throw error;
  }
};

/** Claude only undoes what its person did to the timeline */
const checkMayUndo = async (
  db: Db,
  actor: Actor,
  change: ChangeWithEntries
) => {
  if (actor.via === 'MCP') {
    requireEditor(actor);
    if (change.authorId !== actor.userId) {
      throw new ServiceError(
        'UNAUTHORIZED',
        'Someone else made this change, so it can only be undone on the website'
      );
    }
    // Undoing the deletion of an essay would show it to readers again
    if (change.entries.some((x) => isEssayType(x.entityType))) {
      throw new ServiceError(
        'UNAUTHORIZED',
        'Changes to essays can only be undone on the website'
      );
    }
  }
  await requireMayUndo(db, actor, change);
};

/** Refuses changes that this person may not undo */
export const findUndoableChange = async (
  db: Db,
  actor: Actor,
  changeId: string
) => {
  const change = await findChange(db, changeId);
  if (!change) {
    throw new ServiceError('NOT_FOUND', 'This change does not exist');
  }
  await checkMayUndo(db, actor, change);
  return change;
};

const PREFIXES = { undo: 'undid: ', redo: 'redid: ' };
const withoutPrefix = (summary: string) =>
  summary.replace(/^(undid|redid): /, '');

/**
 * Undoes all of a change, or refuses when something it touches changed since.
 * An undo is a change too, and undoing that is a redo.
 */
export const undoChange = async ({
  db,
  actor,
  changeId,
  reason,
}: {
  db: Db;
  actor: Actor;
  changeId: string;
  reason?: string;
}) => {
  return await inTransaction(db, async (tx) => {
    // So that two people cannot undo it at the same time
    await tx.$queryRaw`SELECT 1 FROM "Change" WHERE "id" = ${changeId} FOR UPDATE`;
    const change = await findUndoableChange(tx, actor, changeId);

    const action = change.action === 'undo' ? 'redo' : 'undo';
    const pageIds = change.entries
      .filter(({ entityType }) => entityType === 'essayDetails')
      .map(({ entityId }) => entityId ?? '');
    const getUrls = async () =>
      (
        await tx.page.findMany({
          where: { id: { in: pageIds } },
          select: { url: true },
        })
      ).map(({ url }) => url);
    const oldUrls = await getUrls();

    const recorded = await recordChange(
      actor,
      {
        db: tx,
        action,
        reason,
        undoesId: change.id,
        summarize: () => `${PREFIXES[action]}${withoutPrefix(change.summary)}`,
      },
      async (scope) => {
        const entries = change.entries.map((entry) => ({
          id: entry.entityId ?? '',
          entity: parseEntity(entry),
        }));
        for (const { id, entity } of entries) {
          await scope.track(entity.type, id);
        }
        const state = await getUndoState(tx, change);
        if (state.type !== 'ready') throw refuse(state);
        for (const { id, entity } of entries) await putBack(tx, id, entity);
      }
    );
    return {
      changeId: recorded.changeId,
      /** What has to be shown again */
      isTimelineChanged: change.entries.some(({ entityType }) =>
        ['event', 'topic'].includes(entityType)
      ),
      essayUrls: [...oldUrls, ...(await getUrls())],
    };
  });
};
