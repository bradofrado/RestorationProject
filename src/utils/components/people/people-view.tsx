'use client';

import { useState } from 'react';
import { api, type RouterOutputs } from '~/utils/api';
import { type UserRole } from '~/utils/types/auth';
import Button from '../base/buttons/button';
import { describeEditError } from '../edit/describe-edit-error';

type Person = RouterOutputs['people']['search']['people'][number];

const ROLE_NAMES: Record<UserRole, string> = {
  user: 'User',
  edit: 'Editor',
  admin: 'Admin',
};

/** Where admins change what people may do */
export const PeopleView = ({ viewerId }: { viewerId: string }) => {
  const [search, setSearch] = useState('');
  const query = api.people.search.useQuery(search, { keepPreviousData: true });

  return (
    <>
      <h1 className="font-serif text-3xl">People</h1>
      <p className="mt-2 text-sm text-grey">
        A role does not change which essays someone was added to. Change that at
        the top of each essay.
      </p>
      <form
        className="my-4 flex flex-wrap items-end gap-2 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          const value = new FormData(e.currentTarget).get('search');
          setSearch(typeof value === 'string' ? value.trim() : '');
        }}
      >
        <label className="font-medium">
          Name or email
          <input
            name="search"
            type="search"
            maxLength={200}
            className="mt-1 block rounded-md border border-gray-300 py-1.5 text-sm font-normal"
          />
        </label>
        <Button type="submit" mode="secondary">
          Search
        </Button>
      </form>
      {query.error ? (
        <p role="alert">Could not load the people. Reload to try again.</p>
      ) : !query.data ? (
        <p>Loading…</p>
      ) : query.data.people.length === 0 ? (
        <p>Nobody matches this search.</p>
      ) : (
        <ul className="divide-y divide-rule">
          {query.data.people.map((person) => (
            <PersonItem
              key={person.id}
              person={person}
              isViewer={person.id === viewerId}
            />
          ))}
        </ul>
      )}
      {query.data?.hasMore && (
        <p className="mt-4 text-sm text-grey">
          Only the first {query.data.people.length} are shown. Search to find
          others.
        </p>
      )}
    </>
  );
};

const PersonItem = ({
  person: { id, name, email, role },
  isViewer,
}: {
  person: Person;
  isViewer: boolean;
}) => {
  // Every mutation loads the lists again, see src/utils/api.ts
  const change = api.people.changeRole.useMutation();

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
      <div className="min-w-0 break-words">
        <p className="font-medium">
          {name}
          {isViewer && <span className="font-normal text-grey"> (you)</span>}
        </p>
        <p className="text-sm text-grey">{email}</p>
        {change.error && (
          <p role="alert" className="text-sm text-red">
            {describeEditError(change.error)}
          </p>
        )}
      </div>
      <select
        aria-label={`Role of ${name}`}
        className="rounded-md border border-gray-300 py-1.5 pl-3 pr-8 text-sm disabled:text-grey"
        // Nobody can remove their own admin role
        disabled={isViewer || change.isLoading}
        value={change.isLoading ? change.variables?.role : role}
        onChange={(e) =>
          change.mutate({ userId: id, role: e.target.value as UserRole })
        }
      >
        {Object.entries(ROLE_NAMES).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </li>
  );
};
