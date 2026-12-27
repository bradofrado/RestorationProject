'use client';

import dayjs from 'dayjs';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { api, type RouterOutputs } from '~/utils/api';
import { getAuthorName } from '~/utils/change-author';
import {
  HISTORY_SOURCES,
  HISTORY_TYPES,
  type HistoryFilter,
} from '~/utils/types/history';
import Button from '../base/buttons/button';
import { ListSkeleton } from '../base/skeleton';
import { SelectDropdown } from '../base/select-dropdown';
import { ChangeDetails } from './change-details';

type Change = RouterOutputs['history']['getChanges']['changes'][number];

const SOURCE_NAMES = { WEBSITE: 'Website', MCP: 'Claude' };
const TYPE_NAMES = { event: 'Events', topic: 'Topics', essay: 'Essays' };

const groupByDay = (changes: Change[]) => {
  const days: { day: string; changes: Change[] }[] = [];
  for (const change of changes) {
    const day = dayjs(change.createdAt).format('MMMM D, YYYY');
    const last = days[days.length - 1];
    if (last?.day === day) last.changes.push(change);
    else days.push({ day, changes: [change] });
  }
  return days;
};

/** Who changed what, newest first */
export const HistoryView = ({ filter = {} }: { filter?: HistoryFilter }) => {
  const query = api.history.getChanges.useInfiniteQuery(filter, {
    getNextPageParam: ({ nextCursor }) => nextCursor,
  });
  const days = groupByDay(
    query.data?.pages.flatMap(({ changes }) => changes) ?? []
  );

  return (
    <>
      <h1 className="font-serif text-3xl">History</h1>
      <Filters filter={filter} />
      {query.error ? (
        <p role="alert">Could not load the history. Reload to try again.</p>
      ) : !query.data ? (
        <ListSkeleton className="mt-6" />
      ) : days.length === 0 ? (
        <p>No changes to show.</p>
      ) : (
        days.map(({ day, changes }) => (
          <section key={day} className="mt-6">
            <h2 className="border-b border-rule pb-1 text-sm font-medium text-grey">
              {day}
            </h2>
            <ul className="divide-y divide-rule">
              {changes.map((change) => (
                <ChangeItem
                  key={change.id}
                  change={change}
                  isOpenAtFirst={change.id === filter.id}
                />
              ))}
            </ul>
          </section>
        ))
      )}
      {query.hasNextPage && (
        <Button
          mode="secondary"
          className="mt-4"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          Show older changes
        </Button>
      )}
    </>
  );
};

const ChangeItem = ({
  change,
  isOpenAtFirst,
}: {
  change: Change;
  isOpenAtFirst: boolean;
}) => {
  const [isOpen, setIsOpen] = useState(isOpenAtFirst);
  const detailsId = useId();
  return (
    <li>
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={detailsId}
        onClick={() => setIsOpen(!isOpen)}
        className="flex min-h-[44px] w-full items-baseline justify-between gap-4 py-2 text-left hover:underline"
      >
        <span className="min-w-0 break-words">
          <span className="font-medium">{getAuthorName(change)}</span>{' '}
          {change.summary}
          {change.isUndone && <span className="text-grey"> (undone)</span>}
        </span>
        <time
          dateTime={change.createdAt.toISOString()}
          className="shrink-0 text-sm text-grey"
        >
          {dayjs(change.createdAt).format('h:mm A')}
        </time>
      </button>
      <div id={detailsId}>
        {isOpen && (
          <div className="pb-4">
            {change.reason && (
              <p className="mb-2 text-sm">Reason: {change.reason}</p>
            )}
            {change.approvedBy && (
              <p className="mb-2 text-sm">Approved by {change.approvedBy}</p>
            )}
            <ChangeDetails id={change.id} />
          </div>
        )}
      </div>
    </li>
  );
};

const Filters = ({ filter }: { filter: HistoryFilter }) => {
  const router = useRouter();
  const authors = api.history.getAuthors.useQuery();
  const { id, itemId, type, via, authorId } = filter;

  const change = (change: HistoryFilter) => {
    const params = new URLSearchParams();
    for (const [name, value] of Object.entries({ ...filter, ...change })) {
      if (value) params.set(name, value);
    }
    router.push(`/edit/history?${params.toString()}`);
  };

  if (id) {
    return (
      <p className="my-4 text-sm">
        Only one change.{' '}
        <Link href="/edit/history" className="underline underline-offset-4">
          Show everything
        </Link>
      </p>
    );
  }
  return (
    <div className="my-4 flex flex-wrap items-end gap-4 text-sm">
      <Select
        label="Person"
        value={authorId}
        options={(authors.data ?? []).map(({ id, name }) => [id, name])}
        onChange={(authorId) => change({ authorId })}
      />
      <Select
        label="Made with"
        value={via}
        options={HISTORY_SOURCES.map((x) => [x, SOURCE_NAMES[x]])}
        onChange={(via) => change({ via })}
      />
      {itemId ? (
        <p className="py-1.5">
          Only one {type ?? 'item'}.{' '}
          <Link href="/edit/history" className="underline underline-offset-4">
            Show everything
          </Link>
        </p>
      ) : (
        <Select
          label="Type"
          value={type}
          options={HISTORY_TYPES.map((x) => [x, TYPE_NAMES[x]])}
          onChange={(type) => change({ type })}
        />
      )}
    </div>
  );
};

interface SelectProps<T extends string> {
  label: string;
  value: T | undefined;
  options: [value: T, name: string][];
  onChange: (value: T | undefined) => void;
}

const Select = <T extends string>({
  label,
  value,
  options,
  onChange,
}: SelectProps<T>) => (
  <div>
    <span aria-hidden className="mb-1 block font-medium">
      {label}
    </span>
    <SelectDropdown<T | ''>
      label={label}
      value={value ?? ''}
      items={[
        { id: '', name: 'All' },
        ...options.map(([id, name]) => ({ id, name })),
      ]}
      onChange={(value) => onChange(value || undefined)}
    />
  </div>
);
