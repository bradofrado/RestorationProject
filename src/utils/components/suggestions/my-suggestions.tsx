'use client';

import dayjs from 'dayjs';
import Link from 'next/link';
import { api, type RouterOutputs } from '~/utils/api';
import { SUGGEST_URL } from '~/utils/types/suggestions';
import Button from '../base/buttons/button';
import { ListSkeleton } from '../base/skeleton';
import { describeEditError } from '../edit/describe-edit-error';
import { describeSuggestion } from './describe-suggestion';

type Suggestion =
  RouterOutputs['suggestions']['getMine']['suggestions'][number];

const STATUS_NAMES = {
  PENDING: 'Waiting for review',
  APPLIED: 'Approved',
  REJECTED: 'Not approved',
  WITHDRAWN: 'Withdrawn',
};

/** What this person sent for review, and what became of it */
export const MySuggestions = () => {
  const query = api.suggestions.getMine.useInfiniteQuery(
    {},
    { getNextPageParam: ({ nextCursor }) => nextCursor }
  );
  const suggestions = query.data?.pages.flatMap((x) => x.suggestions) ?? [];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-serif text-3xl">My suggestions</h1>
        <Link href={SUGGEST_URL} className="underline underline-offset-4">
          Suggest an event
        </Link>
      </div>
      {query.error ? (
        <p role="alert" className="mt-4">
          Could not load your suggestions. Reload to try again.
        </p>
      ) : !query.data ? (
        <ListSkeleton className="mt-4" />
      ) : suggestions.length === 0 ? (
        <p className="mt-4">You have not suggested anything yet.</p>
      ) : (
        <ul className="mt-4 divide-y divide-rule">
          {suggestions.map((suggestion) => (
            <SuggestionItem key={suggestion.id} suggestion={suggestion} />
          ))}
        </ul>
      )}
      {query.hasNextPage && (
        <Button
          mode="secondary"
          className="mt-4"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          Show older suggestions
        </Button>
      )}
    </>
  );
};

const SuggestionItem = ({
  suggestion: {
    id,
    status,
    summary,
    reviewNote,
    createdAt,
    isUndone,
    wasEdited,
    entries,
  },
}: {
  suggestion: Suggestion;
}) => {
  // Every mutation loads the lists again, see src/utils/api.ts
  const withdraw = api.suggestions.withdraw.useMutation();
  return (
    <li className="py-4">
      <p className="text-sm text-grey">
        {dayjs(createdAt).format('MMMM D, YYYY')} ·{' '}
        <span className="font-medium text-ink">
          {STATUS_NAMES[status]}
          {isUndone && ', and undone later'}
        </span>
      </p>
      <p className="break-words">You {describeSuggestion(summary)}</p>
      {wasEdited && (
        <p className="text-sm">An admin edited it before approving it.</p>
      )}
      {reviewNote && (
        <p className="mt-1 whitespace-pre-wrap break-words text-sm">
          Note from the reviewer: {reviewNote}
        </p>
      )}
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer">Details</summary>
        {entries.map((entry) => (
          <dl
            key={entry.id}
            className="mt-2 space-y-1 rounded-md border border-rule p-3"
          >
            {entry.rows.map(({ label, before, after }) => (
              <div key={label} className="flex gap-3">
                <dt className="w-24 shrink-0 text-grey">{label}</dt>
                <dd className="min-w-0 whitespace-pre-wrap break-words">
                  {before !== null && (
                    <del className="block text-grey">{before}</del>
                  )}
                  {after ?? 'None'}
                </dd>
              </div>
            ))}
          </dl>
        ))}
      </details>
      {status === 'PENDING' && (
        <Button
          mode="secondary"
          className="mt-3"
          disabled={withdraw.isLoading}
          onClick={() => withdraw.mutate(id)}
        >
          Withdraw
        </Button>
      )}
      {withdraw.error && (
        <p role="alert" className="mt-2 text-sm text-red">
          {describeEditError(withdraw.error)}
        </p>
      )}
    </li>
  );
};
