import { type Prisma } from '@prisma/client';
import { type HistoryFilter } from '~/utils/types/history';
import { type EntityType, ESSAY_TYPES, parseEntity } from '../change-copies';
import { describeEntity, getNames } from '../change-rows';
import { type Db } from '../db';
import { type Actor } from '../services/actor';
import { ServiceError } from '../services/error';
import { essayAccess, getOpenEssayIds } from '../services/essay-access';
import { findChange, getUndoState, mayUndo } from '../services/undo';
import { isSentBy } from './suggestionDAO';

const PAGE_SIZE = 30;

const ENTITY_TYPES: Record<NonNullable<HistoryFilter['type']>, EntityType[]> = {
  event: ['event'],
  topic: ['topic'],
  essay: ESSAY_TYPES,
};

/**
 * What someone may see of the change log. Editors see every change to the
 * timeline, and everyone sees the changes to essays that they can open.
 */
const whereMaySee = async (
  db: Db,
  viewer: Actor
): Promise<Prisma.ChangeWhereInput> => {
  if (viewer.role === 'admin') return {};
  const ids = await getOpenEssayIds(db, viewer);
  if (viewer.role === 'edit') {
    return {
      entries: {
        none: { entityType: { in: ESSAY_TYPES }, entityId: { notIn: ids } },
      },
    };
  }
  if (!ids.length) {
    throw new ServiceError(
      'UNAUTHORIZED',
      'Only editors and people who can open an essay can see the history'
    );
  }
  const ofTheirEssays = {
    entityType: { in: ESSAY_TYPES },
    entityId: { in: ids },
  };
  return { entries: { some: ofTheirEssays, every: ofTheirEssays } };
};

/** Newest first. The copies are left out, because essays are long. */
export const getChanges = async ({
  db,
  viewer,
  filter: { id, authorId, via, type, itemId },
  cursor,
}: {
  db: Db;
  viewer: Actor;
  filter: HistoryFilter;
  cursor?: string;
}) => {
  const where: Prisma.ChangeWhereInput = {
    id,
    status: 'APPLIED',
    authorId,
    via,
    entries: type && {
      some: { entityType: { in: ENTITY_TYPES[type] }, entityId: itemId },
    },
    AND: await whereMaySee(db, viewer),
  };
  const changes = await db.change.findMany({
    where,
    // A suggestion belongs to the day that it was approved
    orderBy: [{ appliedAt: 'desc' }, { id: 'desc' }],
    take: PAGE_SIZE + 1,
    ...(cursor && { cursor: { id: cursor }, skip: 1 }),
    select: {
      id: true,
      summary: true,
      reason: true,
      authorName: true,
      via: true,
      clientName: true,
      createdAt: true,
      appliedAt: true,
      reviewer: { select: { name: true } },
      undoneBy: { select: { id: true } },
    },
  });
  const shown = changes.slice(0, PAGE_SIZE);
  return {
    changes: shown.map(({ undoneBy, reviewer, appliedAt, ...change }) => ({
      ...change,
      createdAt: appliedAt ?? change.createdAt,
      approvedBy: reviewer?.name,
      isUndone: undoneBy !== null,
    })),
    nextCursor:
      changes.length > PAGE_SIZE ? shown[shown.length - 1]?.id : undefined,
  };
};

/** The old and new values of one change, and whether it can be undone */
export const getChange = async ({
  db,
  viewer,
  id,
}: {
  db: Db;
  viewer: Actor;
  id: string;
}) => {
  const change = await findChange(db, id, await whereMaySee(db, viewer));
  if (!change) {
    throw new ServiceError('NOT_FOUND', 'This change does not exist');
  }
  const names = await getNames(db, viewer);
  const editableIds = new Set<string>();
  for (const { entityType, entityId } of change.entries) {
    if (!entityId || !ESSAY_TYPES.some((type) => type === entityType)) continue;
    const { canEdit } = await essayAccess(db, viewer, entityId);
    if (canEdit) editableIds.add(entityId);
  }
  return {
    id: change.id,
    isUndo: change.action === 'undo',
    undo: await getUndoState(db, change),
    mayUndo: await mayUndo(db, viewer, change),
    entries: change.entries.map((entry) => {
      const entity = parseEntity(entry);
      return {
        id: entry.id,
        itemId: entry.entityId ?? '',
        type: entity.type,
        isNew: entity.before === null,
        title: getTitle(entity, entry.entityId ?? '', names.essays),
        rows: describeEntity(entity, names),
        /** The sides with text that this person can restore */
        versions: editableIds.has(entry.entityId ?? '')
          ? getVersions(entity)
          : [],
      };
    }),
  };
};

const getTitle = (
  entity: ReturnType<typeof parseEntity>,
  id: string,
  essays: Map<string, string>
) => {
  switch (entity.type) {
    case 'event':
      return entity.after.text;
    case 'topic':
      return entity.after.name;
    case 'essayDetails':
      return entity.after.title;
    default:
      return essays.get(id) ?? '';
  }
};

const getVersions = (entity: ReturnType<typeof parseEntity>) => {
  const sides = ['before', 'after'] as const;
  switch (entity.type) {
    case 'essayDraft':
      return sides.filter((side) => entity[side]?.draft);
    case 'essayPublished':
      return sides.filter((side) => entity[side]?.published);
    default:
      return [];
  }
};

/**
 * For Claude, newest first: what happened to events and topics, or everything
 * that this person sent for review.
 */
export const getTimelineChanges = async ({
  db,
  viewerId,
  isOwnSuggestions,
  eventId,
  limit,
  cursor,
}: {
  db: Db;
  viewerId: string;
  isOwnSuggestions: boolean;
  eventId?: number;
  limit: number;
  cursor?: string;
}) => {
  const changes = await db.change.findMany({
    where: {
      ...(isOwnSuggestions ? isSentBy(viewerId) : { status: 'APPLIED' }),
      entries: {
        some:
          eventId === undefined
            ? { entityType: { in: ['event', 'topic'] } }
            : { entityType: 'event', entityId: String(eventId) },
      },
    },
    orderBy: [
      isOwnSuggestions ? { createdAt: 'desc' } : { appliedAt: 'desc' },
      { id: 'desc' },
    ],
    take: limit + 1,
    ...(cursor && { cursor: { id: cursor }, skip: 1 }),
    select: {
      id: true,
      status: true,
      summary: true,
      reason: true,
      reviewNote: true,
      authorId: true,
      authorName: true,
      via: true,
      clientName: true,
      createdAt: true,
      appliedAt: true,
      undoneBy: { select: { id: true } },
      entries: {
        where: { entityType: 'event', entityId: { not: null } },
        select: { entityId: true },
        orderBy: { seq: 'asc' },
      },
    },
  });
  const shown = changes.slice(0, limit);
  return {
    changes: shown,
    nextCursor:
      changes.length > limit ? shown[shown.length - 1]?.id : undefined,
  };
};

/** Everyone who changed something that this person can see */
export const getChangeAuthors = async (db: Db, viewer: Actor) =>
  db.user.findMany({
    where: {
      changes: {
        some: { status: 'APPLIED', AND: await whereMaySee(db, viewer) },
      },
    },
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  });
