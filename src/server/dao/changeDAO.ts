import { type Prisma } from '@prisma/client';
import { type HistoryFilter } from '~/utils/types/history';
import { type EntityType, parseEntity } from '../change-copies';
import { describeEntity, getNames } from '../change-rows';
import { type Db } from '../db';
import { ServiceError } from '../services/error';
import { findChange, getUndoState } from '../services/undo';
import { isSentBy } from './suggestionDAO';

const PAGE_SIZE = 30;

const ENTITY_TYPES: Record<NonNullable<HistoryFilter['type']>, EntityType[]> = {
  event: ['event'],
  topic: ['topic'],
  essay: ['essayDetails', 'essayDraft', 'essayPublished'],
};

/** Newest first. The copies are left out, because essays are long. */
export const getChanges = async ({
  db,
  filter: { id, authorId, via, type, itemId },
  cursor,
}: {
  db: Db;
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
export const getChange = async ({ db, id }: { db: Db; id: string }) => {
  const change = await findChange(db, id);
  if (!change) {
    throw new ServiceError('NOT_FOUND', 'This change does not exist');
  }
  const names = await getNames(db);
  return {
    id: change.id,
    isUndo: change.action === 'undo',
    undo: await getUndoState(db, change),
    entries: change.entries.map((entry) => {
      const entity = parseEntity(entry);
      return {
        id: entry.id,
        itemId: entry.entityId ?? '',
        type: entity.type,
        isNew: entity.before === null,
        title: getTitle(entity, entry.entityId ?? '', names.essays),
        rows: describeEntity(entity, names),
        /** The sides that hold the text of an essay, which can be restored */
        versions: getVersions(entity),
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

/** Everyone who changed something */
export const getChangeAuthors = (db: Db) =>
  db.user.findMany({
    where: { changes: { some: { status: 'APPLIED' } } },
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  });
