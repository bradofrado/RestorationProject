import { Prisma } from '@prisma/client';
import { type EntityType, getChangedFields, loadCopy } from './change-copies';
import {
  type EntityWithId,
  getOperation,
  summarizeEntities,
} from './change-summary';
import { type Db, inTransaction } from './db';
import { type Actor } from './services/actor';

export interface ChangeScope {
  tx: Prisma.TransactionClient;
  /** Call this before writing to it */
  track: (type: EntityType, id: string | number) => Promise<void>;
  /** Call this after adding it, since its id is not known before */
  trackNew: (type: EntityType, id: string | number) => void;
}

interface ChangeOptions {
  db: Db;
  /** Such as `event.update` */
  action: string;
  reason?: string;
  /** For the undo of another change, or a summary that says more */
  undoesId?: string;
  summarize?: (summary: string) => string;
}

/**
 * Runs `run` and records what it changed as one change, in one transaction, so
 * that neither is saved without the other. Joins the transaction that `db` may
 * already be. `changeId` is null when nothing changed.
 */
export const recordChange = <T>(
  actor: Actor,
  { db, action, reason, undoesId, summarize = (x) => x }: ChangeOptions,
  run: (scope: ChangeScope) => Promise<T>
): Promise<{ result: T; changeId: string | null }> =>
  inTransaction(db, async (tx) => {
    const tracked = new Map<
      string,
      { type: EntityType; id: string; before: object | null }
    >();
    const result = await run({
      tx,
      track: async (type, entityId) => {
        const id = String(entityId);
        const key = `${type}:${id}`;
        if (tracked.has(key)) return;
        const before = await loadCopy(tx, type, id, { isLocked: true });
        tracked.set(key, { type, id, before });
      },
      trackNew: (type, entityId) => {
        const id = String(entityId);
        tracked.set(`${type}:${id}`, { type, id, before: null });
      },
    });

    const entities: EntityWithId[] = [];
    for (const { type, id, before } of tracked.values()) {
      const after = await loadCopy(tx, type, id);
      if (!after || !getChangedFields(before, after).length) continue;
      entities.push({ type, id, before, after } as EntityWithId);
    }
    if (!entities.length) return { result, changeId: null };

    // Not the database's clock, which gives when the transaction started. That
    // can be before a change that this one had to wait for.
    const now = new Date();
    const { id } = await tx.change.create({
      data: {
        status: 'APPLIED',
        via: actor.via,
        clientName: actor.clientName,
        action,
        summary: summarize(await summarizeEntities(tx, entities)),
        reason,
        authorId: actor.userId,
        authorName: actor.name,
        undoesId,
        createdAt: now,
        appliedAt: now,
        entries: {
          create: entities.map((entity, seq) => ({
            seq,
            entityType: entity.type,
            entityId: entity.id,
            op: getOperation(entity),
            before: (entity.before ?? Prisma.DbNull) as Prisma.InputJsonValue,
            after: entity.after as Prisma.InputJsonValue,
          })),
        },
      },
      select: { id: true },
    });
    return { result, changeId: id };
  });
