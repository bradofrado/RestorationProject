import { type Prisma } from '@prisma/client';
import { type HistoryFilter } from '~/utils/types/history';
import { type EntityType, parseEntity } from '../change-copies';
import { describeEntity, getNames } from '../change-rows';
import { type Db } from '../db';
import { ServiceError } from '../services/error';
import { findChange, getUndoState } from '../services/undo';

const PAGE_SIZE = 30;

const ENTITY_TYPES: Record<NonNullable<HistoryFilter['type']>, EntityType[]> = {
  event: ['event'],
  topic: ['topic'],
  essay: ['essayDetails', 'essayDraft', 'essayPublished'],
};

/** Newest first. The copies are left out, because essays are long. */
export const getChanges = async ({
  db,
  filter: { authorId, via, type, itemId },
  cursor,
}: {
  db: Db;
  filter: HistoryFilter;
  cursor?: string;
}) => {
  const where: Prisma.ChangeWhereInput = {
    status: 'APPLIED',
    authorId,
    via,
    entries: type && {
      some: { entityType: { in: ENTITY_TYPES[type] }, entityId: itemId },
    },
  };
  const changes = await db.change.findMany({
    where,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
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
      undoneBy: { select: { id: true } },
    },
  });
  const shown = changes.slice(0, PAGE_SIZE);
  return {
    changes: shown.map(({ undoneBy, ...change }) => ({
      ...change,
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

/** Everyone who changed something */
export const getChangeAuthors = (db: Db) =>
  db.user.findMany({
    where: { changes: { some: { status: 'APPLIED' } } },
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  });
