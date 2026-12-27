import { z } from 'zod4';
import { getChange, getTimelineChanges } from '~/server/dao/changeDAO';
import { revalidateEvents } from '~/server/revalidate';
import { withdrawSuggestion } from '~/server/services/suggestions';
import {
  findUndoableChange,
  undoChange,
  type UndoState,
} from '~/server/services/undo';
import { canEdit } from '~/utils/can-edit';
import { getAuthorName } from '~/utils/change-author';
import { getChangeUrl } from '~/utils/types/history';
import { SUGGESTIONS_URL } from '~/utils/types/suggestions';
import { getSiteUrl } from './config';
import { reason } from './event-tools';
import { defineTool, type Tool } from './tool';

const MAX_PAGE = 50;

const changeId = z
  .string()
  .min(1)
  .max(100)
  .describe('The changeId from a write, or the id from list_changes');

const STATUSES = {
  PENDING: 'waiting_for_review',
  APPLIED: 'applied',
  REJECTED: 'rejected',
  WITHDRAWN: 'withdrawn',
};

const listChangesTool = defineTool({
  name: 'list_changes',
  title: 'List changes',
  description:
    'Lists what people changed on the timeline, newest first. With mySuggestions, it lists what this person sent for review instead, with the notes of the reviewers. People who are not editors only get their own suggestions.',
  annotations: { readOnlyHint: true, openWorldHint: false },
  inputSchema: z.strictObject({
    mySuggestions: z
      .boolean()
      .default(false)
      .describe('List what this person sent for review'),
    eventId: z.number().int().optional().describe('Only changes to this event'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(MAX_PAGE)
      .default(20)
      .describe('How many changes to return'),
    cursor: z
      .string()
      .max(100)
      .optional()
      .describe('The nextCursor of the last answer, for the next page'),
  }),
  run: async ({ mySuggestions: isAsked, ...input }, { db, actor }) => {
    // The history is for editors, as it is on the website
    const mySuggestions = isAsked || !canEdit(actor);
    const { changes, nextCursor } = await getTimelineChanges({
      db,
      viewerId: actor.userId,
      isOwnSuggestions: mySuggestions,
      ...input,
    });
    return {
      changes: changes.map((change) => ({
        id: change.id,
        status: STATUSES[change.status],
        who: getAuthorName(change),
        isByThisPerson: change.authorId === actor.userId,
        what: change.summary,
        reason: change.reason ?? undefined,
        reviewNote: mySuggestions ? change.reviewNote ?? undefined : undefined,
        when: (mySuggestions
          ? change.createdAt
          : change.appliedAt ?? change.createdAt
        ).toISOString(),
        isUndone: change.undoneBy !== null,
        eventIds: change.entries.map(({ entityId }) => Number(entityId)),
        url: getSiteUrl(
          mySuggestions ? SUGGESTIONS_URL : getChangeUrl(change.id)
        ),
      })),
      nextCursor,
    };
  },
});

const withdrawSuggestionTool = defineTool({
  name: 'withdraw_suggestion',
  title: 'Withdraw a suggestion',
  description:
    'Takes back something that this person sent for review, as long as nobody has reviewed it. It cannot be sent again without making it again.',
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false,
  },
  inputSchema: z.strictObject({ changeId }),
  run: async ({ changeId }, { db, actor }) => {
    await withdrawSuggestion({ db, actor, changeId });
    return {
      status: 'withdrawn',
      message: 'The suggestion was taken back. The site has not changed.',
      changeId,
    };
  },
});

const describeState = (state: UndoState) => {
  switch (state.type) {
    case 'ready':
      return { canUndo: true };
    case 'undone':
      return { canUndo: false, why: 'It was already undone.' };
    case 'never':
      return { canUndo: false, why: 'This kind of change cannot be undone.' };
    case 'blocked':
      return {
        canUndo: false,
        why: 'It was changed since.',
        laterChanges: state.laterChanges.map((change) => ({
          id: change.id,
          who: getAuthorName(change),
          what: change.summary,
          when: change.createdAt.toISOString(),
        })),
      };
  }
};

const undoChangeTool = defineTool({
  name: 'undo_change',
  title: 'Undo a change',
  description:
    'Undoes all of a change that this person made, for editors and admins. Without confirm, it only shows what would happen, so call it that way first and ask the person. Undoing an undo brings the change back.',
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false,
  },
  inputSchema: z.strictObject({
    changeId,
    reason: reason.optional().describe('Why it is undone, for the change log'),
    confirm: z
      .boolean()
      .default(false)
      .describe('True to undo it. Otherwise nothing changes.'),
  }),
  run: async ({ changeId, reason, confirm }, { db, actor }) => {
    if (!confirm) {
      const { summary } = await findUndoableChange(db, actor, changeId);
      const { undo, entries } = await getChange({
        db,
        viewer: actor,
        id: changeId,
      });
      return {
        status: 'preview',
        message: 'Nothing has changed.',
        change: summary,
        ...describeState(undo),
        effects: entries.map(({ type, itemId, title, isNew, rows }) => ({
          type,
          id: Number(itemId),
          text: title,
          ...(isNew
            ? { effect: 'deleted' }
            : {
                effect: 'put back',
                fields: rows.map(({ label, before, after }) => ({
                  field: label,
                  now: after,
                  afterUndo: before,
                })),
              }),
        })),
      };
    }
    const undone = await undoChange({ db, actor, changeId, reason });
    if (undone.isTimelineChanged) await revalidateEvents(db);
    return {
      status: 'applied',
      message: 'The change was undone. This is live on the site.',
      changeId: undone.changeId,
      url: undone.changeId && getSiteUrl(getChangeUrl(undone.changeId)),
    };
  },
});

export const CHANGE_TOOLS: Tool[] = [
  listChangesTool,
  withdrawSuggestionTool,
  undoChangeTool,
];
