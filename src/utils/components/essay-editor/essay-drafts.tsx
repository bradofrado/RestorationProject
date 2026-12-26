'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { api, type RouterOutputs } from '~/utils/api';
import {
  ConflictError,
  type SaveStatus,
} from '~/utils/essay-document/autosave';
import {
  type EssayDocumentBlock,
  essayDraftSchema,
} from '~/utils/essay-document/schema';
import { getPageUrl } from '~/utils/get-page-url';
import { getHistoryUrl } from '~/utils/types/history';
import { useGetCategories } from '~/utils/services/TimelineService';
import Button from '../base/buttons/button';
import { describeError, getErrorCode } from './describe-error';
import { DetailsForm } from './details-form';
import { useAutosave } from './use-autosave';

const EssayEditor = dynamic(() => import('./essay-editor'), {
  ssr: false,
  loading: () => <p>Loading the editor…</p>,
});

export const EssayDraftPage = ({ pageId }: { pageId: string }) => (
  <div className="mx-auto w-full max-w-4xl px-gutter pb-24 pt-6">
    <Link
      href="/edit/essays"
      className="mb-4 inline-block text-sm underline underline-offset-4"
    >
      All essays
    </Link>
    <EssayDraft pageId={pageId} />
  </div>
);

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
  const router = useRouter();
  // Mutation hooks load every query again afterwards, which is too much here
  const utils = api.useUtils();
  const { client } = utils;
  const pageId = draft.page.id;
  const [page, setPage] = useState(draft.page);
  const [isChanged, setIsChanged] = useState(draft.isChanged);
  const latestRevision = useRef(draft.revision);
  const [error, setError] = useState<string>();
  const [isBusy, setIsBusy] = useState(false);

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
          pageId,
          revision,
          document: result.data,
        });
        setIsChanged(saved.isChanged);
        latestRevision.current = saved.revision;
        return saved.revision;
      } catch (error) {
        if (getErrorCode(error) === 'CONFLICT') throw new ConflictError();
        throw new Error(describeError(error));
      }
    },
  });

  /** For the buttons, so that only one of them works at a time */
  const run = async (action: () => Promise<void>) => {
    setIsBusy(true);
    setError(undefined);
    try {
      await action();
      // The list of essays shows titles and what is published
      void utils.page.getPages.invalidate();
    } catch (error) {
      setError(`That did not work. ${describeError(error)}.`);
    }
    setIsBusy(false);
  };

  const onPublish = () =>
    run(async () => {
      const publishedRevision = await autosave.withSaved(async (revision) => {
        try {
          await client.page.publishEssay.mutate({ pageId, revision });
        } catch (error) {
          throw getErrorCode(error) === 'CONFLICT'
            ? new ConflictError()
            : error;
        }
        return revision;
      });
      if (publishedRevision === undefined) return;
      setPage((page) => ({ ...page, isPublished: true }));
      // Something newer can have been saved since then
      setIsChanged(publishedRevision !== latestRevision.current);
    });

  const onUnpublish = () =>
    run(async () => {
      if (!window.confirm('Hide this essay from readers?')) return;
      await client.page.unpublishEssay.mutate(pageId);
      setPage((page) => ({ ...page, isPublished: false }));
    });

  const onDelete = () =>
    run(async () => {
      if (!window.confirm(`Delete "${page.title}"?`)) return;
      await client.page.deletePage.mutate(pageId);
      router.push('/edit/essays');
    });

  const isUpToDate = page.isPublished && !isChanged && status.type === 'saved';
  const url = getPageUrl(page.url);

  return (
    <>
      <h1 className="font-serif text-3xl">{page.title}</h1>
      <details className="my-3 rounded-md border border-rule p-3">
        <summary className="cursor-pointer text-sm font-medium">
          Title, description and address
        </summary>
        <div className="mt-3">
          <DetailsForm
            initial={page}
            label="Save details"
            note={
              page.isPublished &&
              'Readers see changes to these right away, without publishing.'
            }
            onSubmit={async (details) => {
              await client.page.updateEssayDetails.mutate({ pageId, details });
              setPage((page) => ({ ...page, ...details }));
              void utils.page.getPages.invalidate();
            }}
          />
          <Button
            mode="secondary"
            className="mt-4"
            disabled={isBusy}
            onClick={() => void onDelete()}
          >
            Delete essay
          </Button>
        </div>
      </details>
      <div
        data-essay-bar
        className="sticky top-0 z-[5] my-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-rule bg-white py-2 text-sm"
      >
        <div>
          <Status
            status={status}
            onRetry={() => void autosave.flush()}
            onReload={() => void onReload()}
          />
          <p className="text-grey">
            {!page.isPublished
              ? 'Readers cannot see this essay.'
              : isUpToDate
              ? 'Readers see this version.'
              : 'Readers do not see your latest changes yet.'}
          </p>
          {error && (
            <p role="alert" className="text-red">
              {error}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            as="a"
            mode="secondary"
            href={getHistoryUrl('essay', pageId)}
            target="_blank"
          >
            History
          </Button>
          <Button
            as="a"
            mode="secondary"
            href={`${url}?preview`}
            target="_blank"
          >
            Preview
          </Button>
          {page.isPublished && (
            <>
              <Button as="a" mode="secondary" href={url} target="_blank">
                View
              </Button>
              <Button
                mode="secondary"
                disabled={isBusy}
                onClick={() => void onUnpublish()}
              >
                Unpublish
              </Button>
            </>
          )}
          <Button
            className="disabled:opacity-50"
            disabled={isBusy || isUpToDate || status.type === 'conflict'}
            onClick={() => void onPublish()}
          >
            {page.isPublished ? 'Publish changes' : 'Publish'}
          </Button>
        </div>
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
