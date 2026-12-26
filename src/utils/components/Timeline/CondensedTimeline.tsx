'use client';

import { type RestorationTimelineItem } from '~/utils/types/timeline';
import { formatEventDate, getDateType } from '~/utils/event-date';
import { Citations } from './citations';

export interface CondensedTimelineProps {
  items: RestorationTimelineItem[];
  className?: string;
}

type DatedItem = RestorationTimelineItem & { date: string };

const isDated = (item: RestorationTimelineItem): item is DatedItem =>
  item.date !== null;

/**
 * A vertical line with a dot for each event. A filled dot is an exact date, and
 * an open dot is an estimate.
 */
const CondensedTimeline: React.FC<CondensedTimelineProps> = ({
  items,
  className,
}: CondensedTimelineProps) => {
  return (
    <ol className={`pt-2 ${className || ''}`}>
      {items.filter(isDated).map((item) => (
        <TimelineRow item={item} key={item.id} />
      ))}
    </ol>
  );
};

const TimelineRow = ({ item }: { item: DatedItem }) => {
  const isExact = getDateType(item.date) === 'EXACT';

  return (
    <li className="group grid grid-cols-[20px_minmax(0,1fr)] gap-x-[18px]">
      <span aria-hidden="true" className="relative">
        {/* The line runs from the center of the first dot to the last one */}
        <span className="absolute bottom-0 left-[9px] top-0 w-0.5 bg-rail group-first:top-3.5 group-last:bottom-auto group-last:h-3.5 group-only:hidden" />
        <span
          data-testid={isExact ? 'exact-dot' : 'estimate-dot'}
          className={`absolute left-[3.5px] top-[7px] size-[13px] rounded-full border-2 border-red ${
            isExact ? 'bg-red' : 'bg-white'
          }`}
        />
      </span>
      <div className="flex flex-col gap-0.5 pb-7 group-last:pb-0">
        <p className="font-sans text-base font-semibold leading-[27px] text-red">
          {formatEventDate(item.date, item.endDate)}
        </p>
        <p className="font-serif text-lg leading-[1.6] [overflow-wrap:anywhere]">
          <span>{item.text}</span>
          <Citations links={item.links} />
        </p>
      </div>
    </li>
  );
};

export default CondensedTimeline;
