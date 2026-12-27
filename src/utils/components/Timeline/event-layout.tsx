import { type ReactNode } from 'react';
import { type Source } from '~/utils/sources';

interface EventLayoutProps extends React.ComponentPropsWithoutRef<'article'> {
  date: ReactNode;
  topics: ReactNode;
  text: ReactNode;
  /** `EventSource` for each source */
  sources: ReactNode;
}

/** How an event looks, on the timeline and in the preview of a suggestion */
export const EventLayout = ({
  date,
  topics,
  text,
  sources,
  className = '',
  ...rest
}: EventLayoutProps) => (
  <article
    className={`flex-wrap gap-x-10 gap-y-2 border-t border-rule py-[26px] ${className}`}
    {...rest}
  >
    <div className="flex flex-[1_1_170px] flex-col gap-1">
      <div className="flex font-semibold text-red">{date}</div>
      <p className="text-[15px] leading-tight text-grey">{topics}</p>
    </div>
    <div className="flex min-w-0 flex-[999_1_300px] flex-col gap-3.5">
      <p className="max-w-[660px] whitespace-pre-line text-pretty font-serif text-[19px] leading-[1.6] [overflow-wrap:anywhere]">
        {text}
      </p>
      <ul className="flex max-w-[620px] flex-col gap-2.5 text-[15px] leading-normal">
        {sources}
      </ul>
    </div>
  </article>
);

interface EventSourceProps extends Pick<Source, 'note'> {
  /** Left out while there is nothing to open yet */
  link?: string;
  title: ReactNode;
  archive: ReactNode;
}

export const EventSource = ({
  link,
  title,
  archive,
  note,
}: EventSourceProps) => (
  <li className="[overflow-wrap:anywhere]">
    {link ? (
      <a
        href={link}
        target="_blank"
        rel="noreferrer"
        className="font-medium text-red underline underline-offset-[3px] hover:text-red-dark"
      >
        {title} · {archive}
      </a>
    ) : (
      <span className="font-medium text-red">
        {title} · {archive}
      </span>
    )}
    {note && <span className="block text-grey">{note}</span>}
  </li>
);
