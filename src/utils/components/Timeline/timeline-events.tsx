'use client';

import {
  createContext,
  type RefObject,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { countLabel, type PublicEvent } from '~/utils/events';
import { getEventUrl } from '~/utils/get-page-url';
import { type ChartYear, toChartYear } from '~/utils/timeline-opening';

interface TimelineList {
  /** What scrolls */
  containerRef: RefObject<HTMLDivElement>;
  topicId: number | undefined;
  /** The event that the URL links to */
  linkedId: number | undefined;
  /** The first event that the reader sees */
  startId: number | undefined;
  /** The heading of the years that share the last bar */
  laterLabel: string;
  onLoaded: () => void;
}

/** What the timeline knows about its list, which the server sends on its own */
export const TimelineListContext = createContext<TimelineList | undefined>(
  undefined
);

interface YearGroup {
  year: ChartYear;
  events: PublicEvent[];
}

const groupByYear = (events: PublicEvent[]): YearGroup[] => {
  const groups: YearGroup[] = [];
  for (const event of events) {
    const year = toChartYear(event.year);
    const last = groups[groups.length - 1];
    if (last?.year === year) last.events.push(event);
    else groups.push({ year, events: [event] });
  }
  return groups;
};

interface TimelineEventsProps {
  events: PublicEvent[];
  /** For the first few, which are replaced once all of them are there */
  isPartial?: boolean;
}

/**
 * The events under their years. The server sends the events before the first
 * one that the reader sees hidden. They are shown and scrolled past in one go,
 * so that nothing moves when they take the place of the first few.
 */
export const TimelineEvents = ({
  events,
  isPartial = false,
}: TimelineEventsProps) => {
  const list = useContext(TimelineListContext);
  if (!list) throw new Error('TimelineEvents needs a TimelineView around it');
  const { containerRef, topicId, linkedId, startId, laterLabel, onLoaded } =
    list;
  const [isOpen, setIsOpen] = useState(isPartial);
  const startTop = useRef<number>();

  // Not through the container, whose ref is only set after the first effect
  const getStartTop = () =>
    document
      .querySelector(`[data-event="${startId ?? ''}"]`)
      ?.getBoundingClientRect().top;

  useLayoutEffect(() => {
    if (isOpen) return;
    startTop.current = getStartTop();
    setIsOpen(true);
    // Only when the list arrives
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    if (!isOpen || isPartial) return;
    const top = getStartTop();
    if (
      containerRef.current &&
      top !== undefined &&
      startTop.current !== undefined
    ) {
      containerRef.current.scrollTop += top - startTop.current;
    }
    onLoaded();
    // Only when the hidden events are shown
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const groups = useMemo(
    () =>
      groupByYear(
        events.filter(
          ({ topics }) =>
            topicId === undefined || topics.some(({ id }) => id === topicId)
        )
      ),
    [events, topicId]
  );
  const start = events.findIndex(({ id }) => id === startId);
  const hidden = new Set(
    isOpen ? [] : events.slice(0, Math.max(start, 0)).map(({ id }) => id)
  );

  return (
    <>
      {groups.map(({ year, events }) => (
        // The last year fills the container, so that it can reach the top
        <section
          key={year}
          data-year={year}
          aria-labelledby={`year-${year}`}
          hidden={events.every(({ id }) => hidden.has(id))}
          className={isPartial ? '' : 'last:min-h-full'}
        >
          <h2
            id={`year-${year}`}
            className="sticky top-0 bg-white pb-4 pt-2 font-serif text-5xl leading-[1.1] md:pt-0"
          >
            {year === 'later' ? laterLabel : year}
            {!isPartial && (
              <span className="sr-only">
                , {countLabel(events.length, 'event')}
              </span>
            )}
          </h2>
          {events.map((event) => (
            <TimelineEvent
              key={event.id}
              event={event}
              isLinked={event.id === linkedId}
              isHidden={hidden.has(event.id)}
            />
          ))}
        </section>
      ))}
    </>
  );
};

const CopyLink = ({ event }: { event: PublicEvent }) => {
  const [label, setLabel] = useState('Copy link');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        new URL(getEventUrl(event.id), window.location.origin).href
      );
      setLabel('Copied');
    } catch {
      setLabel('Could not copy');
    }
  };

  return (
    <button
      type="button"
      onClick={() => void copy()}
      className="min-h-[44px] self-start text-[15px] text-grey underline underline-offset-[3px] hover:text-red"
    >
      <span aria-live="polite">{label}</span>
      <span className="sr-only"> to the event of {event.date}</span>
    </button>
  );
};

interface TimelineEventProps {
  event: PublicEvent;
  isLinked: boolean;
  isHidden: boolean;
}

const TimelineEvent = ({ event, isLinked, isHidden }: TimelineEventProps) => (
  <article
    data-testid="timeline-event"
    data-event={event.id}
    aria-current={isLinked || undefined}
    className={`${
      isHidden ? 'hidden' : 'flex'
    } flex-wrap gap-x-10 gap-y-2 border-t border-rule py-[26px] ${
      isLinked ? 'bg-tint px-4' : ''
    }`}
  >
    <div className="flex flex-[1_1_170px] flex-col gap-1">
      <p className="font-semibold text-red">{event.date}</p>
      <p className="text-[15px] leading-tight text-grey">
        {event.topics.map(({ name }) => name).join(', ')}
      </p>
      <CopyLink event={event} />
    </div>
    <div className="flex min-w-0 flex-[999_1_300px] flex-col gap-3.5">
      <p className="max-w-[660px] whitespace-pre-line text-pretty font-serif text-[19px] leading-[1.6] [overflow-wrap:anywhere]">
        {event.text}
      </p>
      <ul className="flex max-w-[620px] flex-col gap-2.5 text-[15px] leading-normal">
        {event.sources.map(({ title, archive, note, link }, i) => (
          <li key={i} className="[overflow-wrap:anywhere]">
            <a
              href={link}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-red underline underline-offset-[3px] hover:text-red-dark"
            >
              {title} · {archive}
            </a>
            {note && <span className="block text-grey">{note}</span>}
          </li>
        ))}
      </ul>
    </div>
  </article>
);
