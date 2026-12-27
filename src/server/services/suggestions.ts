import { Prisma } from '@prisma/client';
import { type CopyOf, loadCopy, parseEntity } from '~/server/change-copies';
import { summarizeEntities } from '~/server/change-summary';
import { type ChangeScope, recordApproval } from '~/server/changes';
import { type Db, inTransaction } from '~/server/db';
import {
  FIELDS,
  getSuggestedFields,
  toEventFields,
} from '~/server/suggested-fields';
import { type Decision } from '~/utils/types/suggestions';
import { type Actor, requireAdmin } from './actor';
import { ServiceError } from './error';
import {
  addEvent,
  changeEvent,
  checkDates,
  checkLinks,
  removeEvent,
} from './events';

const changeArgs = {
  include: { entries: { orderBy: { seq: 'asc' } } },
} satisfies Prisma.ChangeDefaultArgs;
type Suggestion = Prisma.ChangeGetPayload<typeof changeArgs>;
type Entry = Suggestion['entries'][number];

/** Takes back a suggestion of this person that nobody has reviewed yet */
export const withdrawSuggestion = async ({
  db,
  actor,
  changeId,
}: {
  db: Db;
  actor: Actor;
  changeId: string;
}) => {
  // Checks and changes it in one step, so that it cannot be approved between
  const { count } = await db.change.updateMany({
    where: { id: changeId, authorId: actor.userId, status: 'PENDING' },
    data: { status: 'WITHDRAWN', closedAt: new Date() },
  });
  if (!count) {
    throw new ServiceError(
      'NOT_FOUND',
      'This person has no suggestion with this id that is waiting for review'
    );
  }
};

const OUTCOMES = {
  APPLIED: 'approved',
  REJECTED: 'rejected',
  WITHDRAWN: 'withdrawn by its author',
};

/** Locks it until the transaction ends, so that only one admin can review it */
const findPending = async (
  tx: Prisma.TransactionClient,
  changeId: string
): Promise<Suggestion> => {
  await tx.$queryRaw`SELECT 1 FROM "Change" WHERE "id" = ${changeId} FOR UPDATE`;
  const change = await tx.change.findUnique({
    where: { id: changeId },
    ...changeArgs,
  });
  if (!change) {
    throw new ServiceError('NOT_FOUND', 'This suggestion does not exist');
  }
  if (change.status !== 'PENDING') {
    throw new ServiceError(
      'CONFLICT',
      `This suggestion was already ${OUTCOMES[change.status]}`
    );
  }
  return change;
};

const parseEvent = (entry: Entry) => {
  const entity = parseEntity(entry);
  if (entity.type !== 'event') {
    throw new Error('Only events can be suggested');
  }
  return entity;
};

/** What the suggestion and the admin change, without what the admin leaves */
const getChanges = (
  before: CopyOf<'event'>,
  after: CopyOf<'event'>,
  current: CopyOf<'event'>,
  { fields = {}, choices = {} }: Decision
) => {
  const suggested = toEventFields(after);
  const used = getSuggestedFields(before, after, current).filter(
    ({ field, isConflict }) => {
      if (field in fields) return false;
      if (isConflict && !choices[field]) {
        throw new ServiceError(
          'CONFLICT',
          `“${FIELDS[field].label}” was changed since this was sent. Choose which one to keep`
        );
      }
      return !isConflict || choices[field] === 'suggested';
    }
  );
  return {
    ...Object.fromEntries(used.map(({ field }) => [field, suggested[field]])),
    ...fields,
  };
};

/** Returns the id of the event */
const applyEntry = async (
  scope: ChangeScope,
  actor: Actor,
  entry: Entry,
  decision: Decision
) => {
  const { before, after } = parseEvent(entry);
  if (!before) {
    const event = { ...toEventFields(after), ...decision.fields };
    checkDates(event);
    checkLinks(event.links);
    if (!event.links.length) {
      throw new ServiceError('BAD_REQUEST', 'An event needs a link');
    }
    return (await addEvent(scope, actor, event)).id;
  }

  const id = Number(entry.entityId);
  await scope.track('event', id);
  const stored = await scope.tx.timelineItem.findUnique({
    where: { id },
    select: { version: true },
  });
  const current = await loadCopy(scope.tx, 'event', String(id));
  if (!stored || !current || current.isDeleted) {
    throw new ServiceError(
      'CONFLICT',
      'This event was deleted since. Reject the suggestion, or bring the event back first'
    );
  }
  // The admin did not see what this would replace
  if (stored.version !== decision.version) {
    throw new ServiceError(
      'CONFLICT',
      'Someone changed this event while you were reviewing it. Reload the page to see their version'
    );
  }
  if (entry.op === 'delete') {
    await removeEvent(scope, id);
  } else {
    await changeEvent(scope, actor, {
      ...getChanges(before, after, current, decision),
      id,
      version: stored.version,
    });
  }
  return id;
};

/** Moves events to a suggestion of their own, by the same author */
const keepWaiting = async (
  tx: Prisma.TransactionClient,
  {
    via,
    clientName,
    action,
    reason,
    authorId,
    authorName,
    createdAt,
  }: Suggestion,
  entries: Entry[]
) => {
  if (!entries.length) return;
  const { id } = await tx.change.create({
    data: {
      status: 'PENDING',
      via,
      clientName,
      action,
      reason,
      authorId,
      authorName,
      // Keeps its place among those that wait
      createdAt,
      summary: await summarizeEntities(
        tx,
        entries.map((entry) => ({ ...parseEvent(entry), id: '' }))
      ),
    },
  });
  await tx.changeEntry.updateMany({
    where: { id: { in: entries.map(({ id }) => id) } },
    data: { changeId: id },
  });
};

/**
 * Applies the given events of a suggestion as one change by its author, or none
 * of them. The other events keep waiting.
 */
export const approveSuggestion = async ({
  db,
  actor,
  changeId,
  events,
  note,
}: {
  db: Db;
  actor: Actor;
  changeId: string;
  events: Decision[];
  note?: string;
}) => {
  requireAdmin(actor);
  await inTransaction(db, async (tx) => {
    const change = await findPending(tx, changeId);
    const decisions = new Map(events.map((x) => [x.entryId, x]));
    const approved = change.entries.filter(({ id }) => decisions.has(id));
    if (!approved.length || approved.length !== decisions.size) {
      throw new ServiceError(
        'NOT_FOUND',
        'Some of these events are not in this suggestion'
      );
    }

    // In the same order as other batches, which could otherwise wait forever
    const ids = approved.flatMap((x) => (x.entityId ? Number(x.entityId) : []));
    if (ids.length) {
      await tx.$queryRaw`SELECT 1 FROM "TimelineItem" WHERE "id" IN (${Prisma.join(
        ids
      )}) ORDER BY "id" FOR UPDATE`;
    }

    await keepWaiting(
      tx,
      change,
      change.entries.filter(({ id }) => !decisions.has(id))
    );
    await recordApproval(
      tx,
      actor,
      { changeId, entries: approved, reviewNote: note },
      async (scope, entry) => {
        try {
          const decision = decisions.get(entry.id);
          if (!decision) throw new Error('An event without a decision');
          return await applyEntry(scope, actor, entry, decision);
        } catch (error) {
          if (!(error instanceof ServiceError) || change.entries.length === 1) {
            throw error;
          }
          // The page numbers the events in the same way
          const number = change.entries.indexOf(entry) + 1;
          throw new ServiceError(
            error.code,
            `Event ${number}: ${error.message}`,
            error.path
          );
        }
      }
    );
  });
};

/** Closes all of a suggestion, with a note for its author */
export const rejectSuggestion = async ({
  db,
  actor,
  changeId,
  note,
}: {
  db: Db;
  actor: Actor;
  changeId: string;
  note: string;
}) => {
  requireAdmin(actor);
  await inTransaction(db, async (tx) => {
    await findPending(tx, changeId);
    await tx.change.update({
      where: { id: changeId },
      data: {
        status: 'REJECTED',
        reviewerId: actor.userId,
        reviewNote: note,
        closedAt: new Date(),
      },
    });
  });
};
