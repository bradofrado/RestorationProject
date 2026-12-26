'use client';

import { type CSSProperties, useEffect } from 'react';
import { FOOTNOTES_ID } from '~/utils/footnotes-id';
import { type Footnote } from '~/utils/essay';

const getNoteId = (number: number) => `note-${number}`;
const getReferenceId = (number: number) => `ref-${number}`;

/** Remembers which citation was followed, since a note can have several */
const followed = new Map<number, HTMLElement>();

export const FootnoteLink = ({ number }: { number: number }) => (
  <a
    href={`#${getNoteId(number)}`}
    data-footnote={number}
    aria-label={`Footnote ${number}`}
    onClick={(e) => {
      followed.set(number, e.currentTarget);
      document
        .getElementById(getNoteId(number))
        ?.focus({ preventScroll: true });
    }}
    className="scroll-mt-10 hover:text-red-dark hover:underline focus:underline"
  >
    {number}
  </a>
);

interface FootnoteListProps {
  title: string;
  footnotes: Footnote[];
  style?: CSSProperties;
}

export const FootnoteList = ({
  title,
  footnotes,
  style,
}: FootnoteListProps) => {
  useEffect(() => {
    // Only the first citation of a note can have the id that the note links to
    footnotes.forEach(({ number }) => {
      const first = document.querySelector(`[data-footnote="${number}"]`);
      if (first) first.id = getReferenceId(number);
    });
    return () => followed.clear();
  }, [footnotes]);

  const onBack = (e: React.MouseEvent, number: number) => {
    const citation = followed.get(number);
    if (!citation?.isConnected) return;

    e.preventDefault();
    citation.scrollIntoView({ block: 'center' });
    citation.focus({ preventScroll: true });
  };

  return (
    <section
      aria-labelledby={FOOTNOTES_ID}
      className="mt-10 border-t border-rule pt-7 font-sans"
      style={style}
    >
      <h2
        id={FOOTNOTES_ID}
        className="mb-[18px] font-serif text-[26px] leading-tight"
      >
        {title}
      </h2>
      <ol className="flex flex-col gap-2.5 text-[15px] leading-[1.55]">
        {footnotes.map(({ number, source }) => (
          <li
            key={number}
            id={getNoteId(number)}
            tabIndex={-1}
            className="grid scroll-mt-10 grid-cols-[28px_minmax(0,1fr)] target:bg-tint focus:bg-tint"
          >
            <span className="font-semibold text-red">{number}</span>
            <span className="[overflow-wrap:anywhere]">
              <a
                href={source.link}
                target="_blank"
                rel="noreferrer"
                className="text-red underline underline-offset-[3px] hover:text-red-dark"
              >
                {source.title}
              </a>
              , {source.archive}{' '}
              <a
                href={`#${getReferenceId(number)}`}
                aria-label={`Back to the text for footnote ${number}`}
                onClick={(e) => onBack(e, number)}
                className="px-1.5 text-red hover:text-red-dark"
              >
                ↩&#xFE0E;
              </a>
              {source.note && (
                <span className="block text-grey">{source.note}</span>
              )}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
};
