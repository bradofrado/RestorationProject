'use client';

import { TRPCClientError } from '@trpc/client';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { api, type RouterOutputs } from '~/utils/api';
import {
  ConflictError,
  type SaveStatus,
} from '~/utils/essay-document/autosave';
import {
  type EssayDocumentBlock,
  essayDraftSchema,
} from '~/utils/essay-document/schema';
import { useGetPages } from '~/utils/services/EventPageService';
import { useGetCategories } from '~/utils/services/TimelineService';
import Button from '../base/buttons/button';
import { useAutosave } from './use-autosave';

const EssayEditor = dynamic(() => import('./essay-editor'), {
  ssr: false,
  loading: () => <p>Loading the editor…</p>,
});

export const EssayDrafts = () => {
  const id = useSearchParams().get('id');
  return (
    <div className="mx-auto w-full max-w-4xl px-gutter pb-24 pt-6">
      <Link
        href={id ? '/edit/essays-next' : '/edit/essays'}
        className="text-sm underline underline-offset-4"
      >
        {id ? 'All essays' : 'Back to the current editor'}
      </Link>
      <p className="my-4 rounded-md bg-tint p-3 text-sm">
        This is a test of the new editor. Drafts save here, but readers will not
        see them, and they will be replaced when the new editor goes live. Keep
        making real changes in the current editor.
      </p>
      {id ? <EssayDraft key={id} pageId={id} /> : <EssayPicker />}
    </div>
  );
};

const EssayPicker = () => {
  const { data: pages, error } = useGetPages();
  if (error) return <p role="alert">Could not load the essays.</p>;
  if (!pages) return <p>Loading…</p>;

  return (
    <>
      <h1 className="font-serif text-3xl">Essays</h1>
      <ul className="mt-3 divide-y divide-rule">
        {pages.map(({ id, title, isPublished }) => (
          <li key={id}>
            <Link
              href={`/edit/essays-next?id=${id}`}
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

type LoadedDraft = NonNullable<RouterOutputs['page']['getEssayDraft']>;

const EssayDraft = ({ pageId }: { pageId: string }) => {
  // The editor owns the draft once it has loaded, so never use an old copy
  const query = api.page.getEssayDraft.useQuery(pageId, {
    cacheTime: 0,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const { data: categories, error } = useGetCategories();
  const [reloads, setReloads] = useState(0);

  if (query.error || error) {
    return <p role="alert">Could not load this essay. Reload to try again.</p>;
  }
  if (query.data === null) {
    return <p>This essay has not been copied to the new editor yet.</p>;
  }
  if (!query.data || !categories) return <p>Loading…</p>;

  return (
    <DraftEditor
      key={reloads}
      draft={query.data}
      categories={categories}
      onReload={async () => {
        await query.refetch();
        setReloads((count) => count + 1);
      }}
    />
  );
};

interface DraftEditorProps {
  draft: LoadedDraft;
  categories: RouterOutputs['timeline']['getCategories'];
  onReload: () => Promise<void>;
}

const DraftEditor = ({ draft, categories, onReload }: DraftEditorProps) => {
  // Mutation hooks load every query again afterwards, which is too much here
  const { client } = api.useUtils();
  const [isChanged, setIsChanged] = useState(draft.isChanged);

  const { autosave, status } = useAutosave<EssayDocumentBlock[]>({
    revision: draft.revision,
    save: async (document, revision) => {
      const result = essayDraftSchema.safeParse(document);
      if (!result.success) {
        throw new Error(
          result.error.issues[0]?.message ?? 'The essay is not valid'
        );
      }
      try {
        const saved = await client.page.saveEssayDraft.mutate({
          pageId: draft.page.id,
          revision,
          document: result.data,
        });
        setIsChanged(saved.isChanged);
        return saved.revision;
      } catch (error) {
        const code =
          error instanceof TRPCClientError &&
          (error.data as { code?: string } | null)?.code;
        if (code === 'CONFLICT') throw new ConflictError();
        throw new Error(
          code === 'UNAUTHORIZED'
            ? 'Sign in again in another tab, then try again'
            : 'Check your connection, then try again'
        );
      }
    },
  });

  return (
    <>
      <h1 className="font-serif text-3xl">{draft.page.title}</h1>
      <div className="sticky top-0 z-[5] my-3 border-b border-rule bg-white py-2 text-sm">
        <Status
          status={status}
          onRetry={() => void autosave.flush()}
          onReload={() => void onReload()}
        />
        {isChanged && (
          <p className="text-grey">
            {draft.page.isPublished
              ? 'This draft is different from the published essay.'
              : 'This essay is not published.'}
          </p>
        )}
      </div>
      <EssayEditor
        initialDocument={draft.draft}
        categories={categories}
        onChange={autosave.change}
      />
    </>
  );
};

interface StatusProps {
  status: SaveStatus;
  onRetry: () => void;
  onReload: () => void;
}

const Status = ({ status, onRetry, onReload }: StatusProps) => {
  switch (status.type) {
    case 'saved':
      return <p role="status">Saved</p>;
    case 'unsaved':
    case 'saving':
      return <p role="status">Saving…</p>;
    case 'error':
      return (
        <p role="alert" className="flex flex-wrap items-center gap-3">
          Couldn&apos;t save. {status.message}.
          <Button mode="secondary" onClick={onRetry}>
            Try again
          </Button>
        </p>
      );
    case 'conflict':
      return (
        <p role="alert" className="flex flex-wrap items-center gap-3">
          This essay was changed in another tab, so your last changes here are
          not saved. Copy anything you need, then reload.
          <Button mode="secondary" onClick={onReload}>
            Reload
          </Button>
        </p>
      );
  }
};
