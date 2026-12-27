import { Prisma } from '@prisma/client';
import { isDeepStrictEqual } from 'node:util';
import {
  type Entity,
  type EntityType,
  getChangedFields,
  loadCopy,
  parseEntity,
} from './change-copies';
import {
  type EntityWithId,
  getOperation,
  summarizeEntities,
} from './change-summary';
import { type Db, inTransaction, TRANSACTION_OPTIONS } from './db';
import { type Actor } from './services/actor';
import { ServiceError } from './services/error';
import { MAX_OPEN_SUGGESTIONS } from '~/utils/types/suggestions';

/** Why a change is right. Reviewers see it, and readers do not. */
export interface Evidence {
  /** The passages that support the change, and the link each one is from */
  quotes: { link: string; quote: string }[];
  /** Similar events that the person said are different ones */
  notDuplicatesOf?: (string | number)[];
}

export interface ChangeScope {
  tx: Prisma.TransactionClient;
  /** Call this before writing to it */
  track: (type: EntityType, id: string | number) => Promise<void>;
  /** Call this after adding it, since its id is not known before */
  trackNew: (type: EntityType, id: string | number) => void;
  addEvidence: (
    type: EntityType,
    id: string | number,
    evidence: Evidence
  ) => void;
}

interface ChangeOptions {
  db: Db;
  /** Such as `event.update` */
  action: string;
  reason?: string;
  /** Saves it for an admin to approve, and changes nothing until then */
  isSuggestion?: boolean;
  /** For the undo of another change, or a summary that says more */
  undoesId?: string;
  summarize?: (summary: string) => string;
}

type Run<T> = (scope: ChangeScope) => Promise<T>;

/** Runs `run`, and finds what it changed */
const trackChanges = async <T>(tx: Prisma.TransactionClient, run: Run<T>) => {
  const tracked = new Map<
    string,
    { type: EntityType; id: string; before: object | null }
  >();
  const evidence = new Map<string, Evidence>();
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
    addEvidence: (type, id, value) => evidence.set(`${type}:${id}`, value),
  });

  const entities: (EntityWithId & { evidence?: Evidence })[] = [];
  for (const [key, { type, id, before }] of tracked) {
    const after = await loadCopy(tx, type, id);
    if (!after || !getChangedFields(before, after).length) continue;
    entities.push({
      type,
      id,
      before,
      after,
      evidence: evidence.get(key),
    } as EntityWithId);
  }
  return { result, entities, summary: await summarizeEntities(tx, entities) };
};

/** Null when nothing changed */
const saveChange = async (
  db: Db,
  actor: Actor,
  {
    action,
    reason,
    undoesId,
    isSuggestion,
    summarize = (x) => x,
  }: ChangeOptions,
  {
    entities,
    summary,
  }: Omit<Awaited<ReturnType<typeof trackChanges>>, 'result'>
) => {
  if (!entities.length) return null;

  // Not the database's clock, which gives when the transaction started. That
  // can be before a change that this one had to wait for.
  const now = new Date();
  const { id } = await db.change.create({
    data: {
      status: isSuggestion ? 'PENDING' : 'APPLIED',
      via: actor.via,
      clientName: actor.clientName,
      action,
      summary: summarize(summary),
      reason,
      authorId: actor.userId,
      authorName: actor.name,
      undoesId,
      createdAt: now,
      appliedAt: isSuggestion ? null : now,
      entries: {
        create: entities.map((entity, seq) => ({
          seq,
          entityType: entity.type,
          // Something new gets its id when it is approved
          entityId: isSuggestion && !entity.before ? null : entity.id,
          op: getOperation(entity),
          before: (entity.before ?? Prisma.DbNull) as Prisma.InputJsonValue,
          after: entity.after as Prisma.InputJsonValue,
          evidence: (entity.evidence ??
            Prisma.DbNull) as unknown as Prisma.InputJsonValue,
        })),
      },
    },
    select: { id: true },
  });
  return id;
};

/**
 * Runs `run` in a transaction that is always taken back, so that a suggestion
 * passes the same checks as a change and holds what it would have stored.
 */
const tryChanges = async <T>(db: Db, run: Run<T>) => {
  if (!('$transaction' in db && db.$transaction)) {
    throw new Error('A suggestion needs a transaction of its own');
  }
  let tried: Awaited<ReturnType<typeof trackChanges<T>>> | undefined;
  const takeBack = new Error('Only a suggestion');
  try {
    await db.$transaction(async (tx) => {
      tried = await trackChanges(tx, run);
      throw takeBack;
    }, TRANSACTION_OPTIONS);
  } catch (error) {
    if (error !== takeBack) throw error;
  }
  if (!tried) throw takeBack;
  return tried;
};

/** Limits spam. Waits for the person's other requests, so that all of them count. */
const checkOpenSuggestions = async (
  tx: Prisma.TransactionClient,
  { userId }: Actor
) => {
  await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
  const count = await tx.change.count({
    where: { authorId: userId, status: 'PENDING' },
  });
  if (count >= MAX_OPEN_SUGGESTIONS) {
    throw new ServiceError(
      'CONFLICT',
      `Only ${MAX_OPEN_SUGGESTIONS} suggestions of one person can wait for review. Withdraw one, or wait until an admin has reviewed some`
    );
  }
};

/**
 * Runs `run` and records what it changed as one change, in one transaction, so
 * that neither is saved without the other. Joins the transaction that `db` may
 * already be. `changeId` is null when nothing changed.
 */
export const recordChange = async <T>(
  actor: Actor,
  options: ChangeOptions,
  run: Run<T>
): Promise<{ result: T; changeId: string | null }> => {
  const { db, isSuggestion } = options;
  if (isSuggestion) {
    const { result, ...changes } = await tryChanges(db, run);
    if (!changes.entities.length) return { result, changeId: null };
    return await inTransaction(db, async (tx) => {
      await checkOpenSuggestions(tx, actor);
      return {
        result,
        changeId: await saveChange(tx, actor, options, changes),
      };
    });
  }
  return await inTransaction(db, async (tx) => {
    const { result, ...changes } = await trackChanges(tx, run);
    return { result, changeId: await saveChange(tx, actor, options, changes) };
  });
};

interface SuggestedEntry {
  id: string;
  entityType: string;
  before: unknown;
  after: unknown;
}

/** Whether what was stored differs from what the contributor sent */
const wasEdited = (suggested: Entity, stored: Entity) =>
  [suggested, stored]
    .flatMap(({ before, after }) => getChangedFields(before, after))
    .some(
      (field) =>
        !isDeepStrictEqual(
          suggested.after[field as keyof Entity['after']],
          stored.after[field as keyof Entity['after']]
        )
    );

/**
 * Runs `apply` for each entry of a suggestion, and turns the suggestion into
 * the change that it made. `apply` returns the id of what it changed. The copies
 * are made again, so that an undo puts back what was there at the approval.
 */
export const recordApproval = async <T extends SuggestedEntry>(
  tx: Prisma.TransactionClient,
  reviewer: Actor,
  {
    changeId,
    entries,
    reviewNote,
  }: { changeId: string; entries: T[]; reviewNote?: string },
  apply: (scope: ChangeScope, entry: T) => Promise<number>
) => {
  const { entities, summary, result } = await trackChanges(
    tx,
    async (scope) => {
      const ids: string[] = [];
      for (const entry of entries) ids.push(String(await apply(scope, entry)));
      return ids;
    }
  );
  for (const [i, entry] of entries.entries()) {
    const stored = entities.find(({ id }) => id === result[i]);
    if (!stored) {
      throw new ServiceError(
        'CONFLICT',
        'Approving this would change nothing, because the site is already like this. Reject it instead'
      );
    }
    await tx.changeEntry.update({
      where: { id: entry.id },
      data: {
        entityId: stored.id,
        op: getOperation(stored),
        before: (stored.before ?? Prisma.DbNull) as Prisma.InputJsonValue,
        after: stored.after as Prisma.InputJsonValue,
        ...(wasEdited(parseEntity(entry), stored) && {
          submitted: entry.after as Prisma.InputJsonValue,
        }),
      },
    });
  }
  const now = new Date();
  await tx.change.update({
    where: { id: changeId },
    data: {
      status: 'APPLIED',
      summary,
      reviewerId: reviewer.userId,
      reviewNote,
      appliedAt: now,
      closedAt: now,
    },
  });
};
