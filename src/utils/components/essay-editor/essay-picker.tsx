'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '~/utils/api';
import { ESSAY_ROLE_NAMES } from '~/utils/essay-access';
import Button from '../base/buttons/button';
import { ListSkeleton } from '../base/skeleton';
import { DetailsForm } from './details-form';

const getEditUrl = (id: string) => `/edit/essays?id=${id}`;

export const EssayPicker = ({ canCreate }: { canCreate: boolean }) => {
  const router = useRouter();
  const { client } = api.useUtils();
  const { data: pages, error } = api.page.getEssays.useQuery();
  const [isAdding, setIsAdding] = useState(false);

  if (error) return <p role="alert">Could not load the essays.</p>;
  if (!pages) {
    return (
      <>
        <h1 className="font-serif text-3xl">Essays</h1>
        <ListSkeleton className="mt-3" lines={1} />
      </>
    );
  }

  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="font-serif text-3xl">Essays</h1>
        {canCreate && (
          <Button
            mode={isAdding ? 'secondary' : 'primary'}
            onClick={() => setIsAdding(!isAdding)}
          >
            {isAdding ? 'Cancel' : 'New essay'}
          </Button>
        )}
      </div>
      {isAdding && (
        <div className="my-4 rounded-md border border-rule p-4">
          <DetailsForm
            initial={{ title: '', description: '', url: '' }}
            label="Create"
            note="Readers will not see it until you publish it."
            onSubmit={async (details) => {
              const { id } = await client.page.createEssay.mutate(details);
              router.push(getEditUrl(id));
            }}
          />
        </div>
      )}
      {!pages.length && (
        <p className="mt-3">
          No essays yet. An owner of an essay can invite you to it.
        </p>
      )}
      <ul className="mt-3 divide-y divide-rule">
        {pages.map(({ id, title, isPublished, role }) => (
          <li key={id}>
            <Link
              href={getEditUrl(id)}
              className="flex min-h-[44px] items-center justify-between gap-4 py-2 hover:underline"
            >
              {title}
              <span className="shrink-0 text-sm text-grey">
                {[
                  !isPublished && 'Not published',
                  role && role !== 'ADMIN' && ESSAY_ROLE_NAMES[role],
                ]
                  .filter(Boolean)
                  .join(', ')}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
};
