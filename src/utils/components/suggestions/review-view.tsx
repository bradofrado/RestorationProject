'use client';

import dayjs from 'dayjs';
import { useState } from 'react';
import { api, type RouterOutputs } from '~/utils/api';
import { getAuthorName } from '~/utils/change-author';
import Button from '../base/buttons/button';
import { ListSkeleton } from '../base/skeleton';
import { describeEditError } from '../edit/describe-edit-error';
import { getChanges } from '../edit/timeline-changes';
import { describeSuggestion } from './describe-suggestion';
import { inputClass } from './event-form-fields';
import { toFields, toValues } from './event-values';
import { type Draft, ReviewEvent, type SuggestedEvent } from './review-event';

type Suggestion =
  RouterOutputs['suggestions']['getPending']['suggestions'][number];

const createDraft = ({ isGone }: SuggestedEvent): Draft => ({
  isChosen: !isGone,
  choices: {},
});

/** What the admin typed, without what stays as it was suggested */
const getEdits = (event: SuggestedEvent, { values, seen = event }: Draft) =>
  values ? getChanges(toFields(toValues(seen.result)), toFields(values)) : {};

/**
 * Remembers what the admin saw when they started. Approving another suggestion
 * loads this one again, and what they typed must not replace what they did not
 * see. The server then refuses it, because the version is old.
 */
const withSeen = (event: SuggestedEvent, draft: Draft): Draft => ({
  ...draft,
  seen:
    draft.values || Object.keys(draft.choices).length
      ? draft.seen ?? { version: event.version, result: event.result }
      : undefined,
});

const getOpenChoices = (event: SuggestedEvent, draft: Draft) =>
  event.rows.filter(
    ({ field, isConflict }) =>
      isConflict &&
      field &&
      !draft.choices[field] &&
      !(field in getEdits(event, draft))
  );

/** Where admins decide about what others suggest, oldest first */
export const ReviewView = () => {
  const query = api.suggestions.getPending.useInfiniteQuery(
    {},
    {
      getNextPageParam: ({ nextCursor }) => nextCursor,
      // An answer that changes while the admin reads would be confusing
      refetchOnWindowFocus: false,
    }
  );
  const suggestions = query.data?.pages.flatMap((x) => x.suggestions) ?? [];

  return (
    <>
      <h1 className="font-serif text-3xl">Review</h1>
      {query.error ? (
        <p role="alert">Could not load the suggestions. Reload to try again.</p>
      ) : !query.data ? (
        <ListSkeleton className="mt-4" lines={3} />
      ) : suggestions.length === 0 ? (
        <p className="mt-4">Nothing is waiting for review.</p>
      ) : (
        suggestions.map((suggestion) => (
          <ReviewItem
            // Starts again when some of the events were approved
            key={suggestion.id}
            suggestion={suggestion}
          />
        ))
      )}
      {query.hasNextPage && (
        <Button
          mode="secondary"
          className="mt-4"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          Show newer suggestions
        </Button>
      )}
    </>
  );
};

const ReviewItem = ({ suggestion }: { suggestion: Suggestion }) => {
  const { id, summary, reason, createdAt, events } = suggestion;
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [note, setNote] = useState('');
  const [needsNote, setNeedsNote] = useState(false);
  const approve = api.suggestions.approve.useMutation();
  const reject = api.suggestions.reject.useMutation();

  const getDraft = (event: SuggestedEvent) =>
    drafts[event.id] ?? createDraft(event);
  const chosen = events.filter((event) => getDraft(event).isChosen);
  const hasOpenChoices = chosen.some(
    (event) => getOpenChoices(event, getDraft(event)).length
  );
  const isBusy = approve.isLoading || reject.isLoading;
  const error = approve.error ?? reject.error;

  const onApprove = () => {
    reject.reset();
    approve.mutate({
      changeId: id,
      note: note.trim() || undefined,
      events: chosen.map((event) => {
        const draft = getDraft(event);
        return {
          entryId: event.id,
          version: (draft.seen ?? event).version,
          fields: getEdits(event, draft),
          choices: draft.choices,
        };
      }),
    });
  };
  const onReject = () => {
    setNeedsNote(!note.trim());
    if (!note.trim()) return;
    approve.reset();
    reject.mutate({ changeId: id, note: note.trim() });
  };

  return (
    <form
      className="mt-6 border-t border-rule pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        onApprove();
      }}
    >
      <h2 className="break-words">
        <span className="font-medium">{getAuthorName(suggestion)}</span>{' '}
        {describeSuggestion(summary)}
      </h2>
      <p className="text-sm text-grey">
        Sent {dayjs(createdAt).format('MMMM D, YYYY, h:mm A')}{' '}
        {suggestion.via === 'MCP' ? 'through an app' : 'on the website'}
      </p>
      {reason && (
        <p className="mt-1 whitespace-pre-wrap break-words text-sm">
          Reason: {reason}
        </p>
      )}
      {events.map((event, i) => (
        <ReviewEvent
          key={event.id}
          event={event}
          number={events.length > 1 ? i + 1 : undefined}
          draft={getDraft(event)}
          onChange={(draft) =>
            setDrafts({ ...drafts, [event.id]: withSeen(event, draft) })
          }
        />
      ))}
      <label className="mt-3 block text-sm font-medium">
        Note to the contributor
        <textarea
          rows={2}
          maxLength={2000}
          className={inputClass}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      {needsNote && !note.trim() && (
        <p role="alert" className="mt-2 text-sm text-red">
          Write a note that says why, then reject it.
        </p>
      )}
      {hasOpenChoices && (
        <p className="mt-2 text-sm">
          Something changed since this was sent. Choose which version to keep
          before you approve it.
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          type="submit"
          disabled={isBusy || !chosen.length || hasOpenChoices}
        >
          {chosen.length === events.length
            ? events.length > 1
              ? `Approve all ${events.length}`
              : 'Approve'
            : `Approve ${chosen.length} of ${events.length}`}
        </Button>
        <Button
          type="button"
          mode="secondary"
          disabled={isBusy}
          onClick={onReject}
        >
          {events.length > 1 ? 'Reject all' : 'Reject'}
        </Button>
      </div>
      {events.length > 1 && chosen.length < events.length && (
        <p className="mt-2 text-sm text-grey">
          The other events keep waiting for review.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red">
          {describeEditError(error)}
        </p>
      )}
    </form>
  );
};
