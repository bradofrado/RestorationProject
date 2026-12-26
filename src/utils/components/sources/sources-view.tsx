'use client';

import { useId, useState } from 'react';
import { countLabel } from '~/utils/events';
import { type Count, type SourceDocument } from '~/utils/sources';
import { Band, PageTitle } from '../public/band';
import { FilterList } from '../public/filter-list';

const INITIAL_ROWS = 12;

type CitingEvents = Record<number, { date: string; text: string } | undefined>;

interface SourcesViewProps {
  documents: SourceDocument[];
  archives: Count[];
  events: CitingEvents;
}

export const SourcesView = ({
  documents,
  archives,
  events,
}: SourcesViewProps) => {
  const searchId = useId();
  const [search, setSearch] = useState('');
  const [archive, setArchive] = useState<string>();
  const [openKey, setOpenKey] = useState<string>();
  const [showAll, setShowAll] = useState(false);

  const query = search.trim().toLowerCase();
  const matches = documents.filter(
    (document) =>
      (archive === undefined || document.group === archive) &&
      `${document.title} ${document.archive}`.toLowerCase().includes(query)
  );
  const shown = showAll ? matches : matches.slice(0, INITIAL_ROWS);

  const onSearch = (value: string) => {
    setSearch(value);
    setShowAll(false);
  };

  const onArchive = (value: string | undefined) => {
    setArchive(value);
    setOpenKey(undefined);
    setShowAll(false);
  };

  return (
    <>
      <Band className="bg-ink py-14 text-white">
        <div className="flex flex-wrap items-end gap-x-16 gap-y-6">
          <div className="flex flex-[1_1_min(480px,100%)] flex-col gap-3.5">
            <PageTitle>Sources</PageTitle>
            <p className="max-w-[560px] text-balance text-lg leading-[1.55] text-band-text">
              Every document behind the timeline, and the events that cite it.
            </p>
          </div>
          <div className="flex flex-[1_1_min(380px,100%)] flex-col gap-2">
            <label htmlFor={searchId} className="font-medium">
              Search sources
            </label>
            <input
              id={searchId}
              type="search"
              value={search}
              onChange={(e) => onSearch(e.target.value)}
              placeholder="Try “letter” or “affidavit”"
              className="min-h-[52px] w-full border-0 px-4 text-[17px] text-ink placeholder:text-grey focus:ring-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            />
          </div>
        </div>
      </Band>
      <Band className="pb-20 pt-10">
        <div className="flex flex-wrap gap-x-[72px] gap-y-8">
          <FilterList<string | undefined>
            title="Archive"
            wide
            options={[
              {
                value: undefined,
                name: 'All sources',
                count: documents.length,
              },
              ...archives.map(({ name, count }) => ({
                value: name,
                name,
                count,
              })),
            ]}
            selected={archive}
            onSelect={onArchive}
            className="flex flex-col gap-0.5"
          />
          <div className="min-w-0 flex-[999_1_min(620px,100%)]">
            <p aria-live="polite" className="mb-4 text-grey">
              {matches.length
                ? `${countLabel(matches.length, 'document')}, most cited first`
                : 'No sources match. Try a shorter word or another archive.'}
            </p>
            {shown.map((document) => (
              <SourceRow
                key={document.key}
                document={document}
                events={events}
                isOpen={document.key === openKey}
                onToggle={() =>
                  setOpenKey(
                    document.key === openKey ? undefined : document.key
                  )
                }
              />
            ))}
            {matches.length > shown.length && (
              <div className="border-t border-rule pt-6">
                <button
                  type="button"
                  onClick={() => setShowAll(true)}
                  className="min-h-[48px] border border-ink px-[22px] font-semibold hover:bg-tint"
                >
                  Show all {matches.length}
                </button>
              </div>
            )}
          </div>
        </div>
      </Band>
    </>
  );
};

interface SourceRowProps {
  document: SourceDocument;
  events: CitingEvents;
  isOpen: boolean;
  onToggle: () => void;
}

const SourceRow = ({ document, events, isOpen, onToggle }: SourceRowProps) => {
  const listId = useId();

  return (
    <div className="border-t border-rule" data-testid="source-row">
      <h2>
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={isOpen ? listId : undefined}
          onClick={onToggle}
          className="group flex w-full items-start justify-between gap-6 py-5 text-left"
        >
          <span className="flex min-w-0 flex-col gap-[5px]">
            <span className="font-serif text-xl leading-[1.4] [overflow-wrap:anywhere] group-hover:text-red">
              {document.title}
            </span>
            <span className="text-[15px] leading-[1.4] text-grey">
              {document.archive}
            </span>
          </span>
          <span className="flex flex-none items-center gap-3 whitespace-nowrap font-medium leading-7">
            {countLabel(document.events.length, 'event')}
            <svg
              aria-hidden="true"
              viewBox="0 0 14 14"
              className="size-3.5 stroke-red stroke-2"
            >
              <path d="M2 7h10" />
              {!isOpen && <path d="M7 2v10" />}
            </svg>
          </span>
        </button>
      </h2>
      {isOpen && (
        <ul id={listId} className="mb-5 bg-tint px-6 pb-3 pt-1 leading-normal">
          {document.events.map(({ id, links }) => (
            <li key={id} className="flex flex-wrap gap-x-7 gap-y-1 py-3.5">
              <span className="flex-[0_0_165px] font-semibold">
                {events[id]?.date}
              </span>
              <span className="min-w-0 flex-[1_1_min(300px,100%)] [overflow-wrap:anywhere]">
                {events[id]?.text}{' '}
                {links.map((link, i) => (
                  <a
                    key={link}
                    href={link}
                    target="_blank"
                    rel="noreferrer"
                    className="mr-3 whitespace-nowrap font-medium text-red underline underline-offset-[3px] hover:text-red-dark"
                  >
                    Open source{i > 0 ? ` ${i + 1}` : ''}
                  </a>
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
