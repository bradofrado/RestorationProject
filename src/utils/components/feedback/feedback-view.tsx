'use client';

import dayjs from 'dayjs';
import { useState } from 'react';
import { api, type RouterOutputs } from '~/utils/api';
import { FEEDBACK_KINDS, type FeedbackKind } from '~/utils/types/feedback';
import Button from '../base/buttons/button';
import { ListSkeleton } from '../base/skeleton';
import { SelectDropdown } from '../base/select-dropdown';

type Feedback = RouterOutputs['feedback']['getFeedback']['feedback'][number];

const KIND_NAMES: Record<FeedbackKind, string> = {
  missing_capability: 'Something is missing',
  workaround: 'Needed a workaround',
  confusing: 'Confusing',
  error: 'Error',
  suggestion: 'Suggestion',
};

/** What assistants report about the tools, for admins, newest first */
export const FeedbackView = () => {
  const [kind, setKind] = useState<FeedbackKind>();
  const query = api.feedback.getFeedback.useInfiniteQuery(
    { kind },
    { getNextPageParam: ({ nextCursor }) => nextCursor }
  );
  const feedback = query.data?.pages.flatMap((x) => x.feedback) ?? [];

  return (
    <>
      <h1 className="font-serif text-3xl">Feedback</h1>
      <p className="mt-2 text-sm text-grey">
        What Claude and ChatGPT report about the site&apos;s tools.
      </p>
      <div className="my-4 text-sm">
        <span aria-hidden className="mb-1 block font-medium">
          Kind
        </span>
        <SelectDropdown<FeedbackKind | ''>
          label="Kind"
          value={kind ?? ''}
          items={[
            { id: '', name: 'All' },
            ...FEEDBACK_KINDS.map((id) => ({ id, name: KIND_NAMES[id] })),
          ]}
          onChange={(value) => setKind(value || undefined)}
        />
      </div>
      {query.error ? (
        <p role="alert">Could not load the feedback. Reload to try again.</p>
      ) : !query.data ? (
        <ListSkeleton lines={3} />
      ) : feedback.length === 0 ? (
        <p>No feedback to show.</p>
      ) : (
        <ul className="divide-y divide-rule border-t border-rule">
          {feedback.map((item) => (
            <FeedbackItem key={item.id} item={item} />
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
          Show older feedback
        </Button>
      )}
    </>
  );
};

const FeedbackItem = ({ item }: { item: Feedback }) => (
  <li className="break-words py-4">
    <p className="text-sm">
      <span className="font-medium">{KIND_NAMES[item.kind]}</span>
      {item.blocked && <span className="font-medium text-red"> · Blocked</span>}
    </p>
    <h2 className="mt-1 whitespace-pre-wrap font-medium">{item.goal}</h2>
    <p className="mt-1 whitespace-pre-wrap">{item.detail}</p>
    {item.toolsTried.length > 0 && (
      <p className="mt-1 text-sm">Tools tried: {item.toolsTried.join(', ')}</p>
    )}
    <p className="mt-1 text-sm text-grey">
      {item.clientName ?? 'An unknown app'} for{' '}
      {item.senderName ?? 'a deleted account'}
      {item.fromUser && ', who asked to send it'},{' '}
      <time dateTime={item.createdAt.toISOString()}>
        {dayjs(item.createdAt).format('MMMM D, YYYY, h:mm A')}
      </time>
    </p>
  </li>
);
