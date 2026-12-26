import Link from 'next/link';
import { getPageUrl } from '~/utils/get-page-url';
import { type EventPage } from '~/utils/types/page';

interface EssayListProps {
  pages: Pick<EventPage, 'id' | 'title' | 'description' | 'url'>[];
  /** Keeps descriptions to three lines */
  clamp?: boolean;
}

export const EssayList = ({ pages, clamp = false }: EssayListProps) => (
  <ul>
    {pages.map(({ id, title, description, url }) => (
      <li key={id} className="border-b border-rule">
        <Link
          href={getPageUrl(url)}
          className="group flex flex-wrap gap-x-12 gap-y-2.5 py-8"
        >
          <span className="flex-[1_1_300px] text-balance font-serif text-[28px] leading-tight group-hover:text-red">
            {title}
          </span>
          <span className="flex-[1_1_300px] text-[17px] leading-[1.6] text-grey">
            <span className={clamp ? 'line-clamp-3' : ''}>{description}</span>
          </span>
        </Link>
      </li>
    ))}
  </ul>
);
