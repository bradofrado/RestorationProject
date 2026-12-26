'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '~/utils/api';
import { useGetPages } from '~/utils/services/EventPageService';
import Button from '../base/buttons/button';
import { DetailsForm } from './details-form';

const getEditUrl = (id: string) => `/edit/essays?id=${id}`;

export const EssayPicker = () => {
  const router = useRouter();
  const { client } = api.useUtils();
  const { data: pages, error } = useGetPages();
  const [isAdding, setIsAdding] = useState(false);

  if (error) return <p role="alert">Could not load the essays.</p>;
  if (!pages) return <p>Loading…</p>;

  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className="font-serif text-3xl">Essays</h1>
        <Button
          mode={isAdding ? 'secondary' : 'primary'}
          onClick={() => setIsAdding(!isAdding)}
        >
          {isAdding ? 'Cancel' : 'New essay'}
        </Button>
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
      <ul className="mt-3 divide-y divide-rule">
        {pages.map(({ id, title, isPublished }) => (
          <li key={id}>
            <Link
              href={getEditUrl(id)}
              className="flex min-h-[44px] items-center justify-between gap-4 py-2 hover:underline"
            >
              {title}
              {!isPublished && (
                <span className="text-sm text-grey">Not published</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
};
