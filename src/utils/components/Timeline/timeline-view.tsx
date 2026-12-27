'use client';

import Link from 'next/link';
import { memo, useMemo, useState } from 'react';
import {
  countLabel,
  DEFAULT_YEAR,
  getChartYears,
  getYearRange,
  hasTopic,
  LAST_CHART_YEAR,
  type PublicEvent,
  type TopicCount,
} from '~/utils/events';
import { getEventUrl, getPageUrl } from '~/utils/get-page-url';
import { type EventPage } from '~/utils/types/page';
import { useQueryState } from '../hooks/query-state';
import { Band } from '../public/band';
import { FilterList } from '../public/filter-list';
import { YearChart, type YearBar } from '../public/year-chart';
import { useActiveYear } from './use-active-year';

type Year = number | 'later';

/** Room for the chart above the events, the same as `scroll-mt` below */
const CHART_HEIGHT = 300;

interface TimelineViewProps {
  events: PublicEvent[];
  topics: TopicCount[];
  /** Published essays, which topics can link to */
  essays: Pick<EventPage, 'id' | 'title' | 'url'>[];
}

const toYear = ({ year }: PublicEvent): Year =>
  year > LAST_CHART_YEAR ? 'later' : year;

const getTick = (year: number, hasLaterBar: boolean) =>
  // The label of the last bar needs the space next to 1845
  year % 5 === 0 && !(hasLaterBar && year === LAST_CHART_YEAR)
    ? String(year)
    : undefined;

export const TimelineView = ({ events, topics, essays }: TimelineViewProps) => {
  const [yearParam, setYear] = useQueryState<Year>({ key: 'year' });
  const [topicParam, setTopic] = useQueryState<number>({ key: 'topic' });

  const [eventParam, setEvent] = useQueryState<number>({ key: 'event' });

  const linkedEvent = events.find(({ id }) => id === eventParam);
  const requestedTopic = topics.find(({ id }) => id === topicParam);
  // A link to an event has to show it, even if its topics changed since
  const topic =
    linkedEvent && !hasTopic(linkedEvent, requestedTopic?.id)
      ? undefined
      : requestedTopic;
  const topicId = topic?.id;
  const topicEvents = useMemo(
    () => events.filter((event) => hasTopic(event, topicId)),
    [events, topicId]
  );

  const range = getYearRange(events);
  const later = getYearRange(
    events.filter(({ year }) => year > LAST_CHART_YEAR)
  );
  const years: Year[] = getChartYears(events);
  if (later) years.push('later');

  const groups = useMemo(() => groupByYear(topicEvents), [topicEvents]);
  const getCount = (year: Year) =>
    groups.find((group) => group.year === year)?.events.length ?? 0;

  const getTarget = (): Year => {
    if (linkedEvent) return toYear(linkedEvent);
    const requested =
      typeof yearParam === 'number' && yearParam > LAST_CHART_YEAR
        ? 'later'
        : yearParam;
    const isKnown = requested !== undefined && years.includes(requested);
    const first = groups[0]?.year ?? DEFAULT_YEAR;
    if (!isKnown && topic) return first;

    // A year without events opens the next one that has some
    const start = years.indexOf(isKnown ? requested : DEFAULT_YEAR);
    return (
      years.slice(Math.max(start, 0)).find((year) => getCount(year) > 0) ??
      groups[groups.length - 1]?.year ??
      first
    );
  };
  const target = getTarget();
  const { containerRef, activeYear, scrollToYear, onScroll } = useActiveYear({
    target,
    yearParam,
    topicId,
    eventId: linkedEvent?.id,
  });
  const selected =
    groups.find(({ year }) => String(year) === activeYear)?.year ?? target;

  if (!range) {
    return (
      <Band className="py-9">
        <h1 className="font-serif text-[34px]">Timeline</h1>
        <p className="mt-4">There are no events yet.</p>
      </Band>
    );
  }

  const bars = years.map((year): YearBar<Year> => {
    const count = getCount(year);
    if (year === 'later' && later) {
      return {
        value: year,
        label:
          later.first === later.last
            ? String(later.first)
            : `${later.first} to ${later.last}`,
        count,
        tick: `${later.first}+`,
      };
    }
    return {
      value: year,
      label: String(year),
      count,
      tick: getTick(Number(year), !!later),
    };
  });

  const essay = essays.find(({ id }) => id === topic?.pageId);
  const laterLabel = bars[bars.length - 1]?.label.replace(' to ', '–') ?? '';

  const onYear = (year: Year) => {
    scrollToYear(year);
    setYear(year);
    setEvent(undefined);
    // On phones the events can be below the topics, out of view
    containerRef.current?.scrollIntoView({ block: 'nearest' });
  };

  const onTopic = (id: number | undefined) => {
    // Keeps the year in the URL, which would otherwise follow the topic
    setYear(selected);
    setTopic(id);
    setEvent(undefined);
    // The lower topics can push the start of the events behind the chart
    const container = containerRef.current;
    if (container && container.getBoundingClientRect().top < CHART_HEIGHT) {
      container.scrollIntoView({ block: 'nearest' });
    }
  };

  return (
    <>
      {/* Stays in view while the page scrolls, unless the window is too short */}
      <Band className="z-10 bg-ink pb-5 pt-8 text-white [@media(min-height:640px)]:sticky [@media(min-height:640px)]:top-0">
        <h1 className="font-serif text-[34px] leading-[1.15]">
          Timeline, {range.first} to {range.last}
        </h1>
        <YearChart
          bars={bars}
          selected={selected}
          onSelect={onYear}
          disableEmpty
          height={120}
          className="mt-5"
        />
      </Band>
      <Band className="pb-[72px] pt-9">
        <div className="flex flex-wrap gap-x-[72px] gap-y-8">
          <FilterList<number | undefined>
            title="Topics"
            options={[
              { value: undefined, name: 'All topics', count: events.length },
              ...topics.map(({ id, name, count }) => ({
                value: id,
                name,
                count,
              })),
            ]}
            selected={topic?.id}
            onSelect={onTopic}
            className="grid grid-cols-2 gap-x-1.5 gap-y-0.5 md:grid-cols-1"
          />
          <div className="min-w-0 flex-[999_1_min(560px,100%)]">
            {essay && (
              <p className="mb-5">
                <Link
                  href={getPageUrl(essay.url)}
                  className="inline-flex min-h-[44px] items-center font-semibold text-red underline underline-offset-4 hover:text-red-dark"
                >
                  Read the essay: {essay.title}
                </Link>
              </p>
            )}
            <div
              ref={containerRef}
              onScroll={onScroll}
              role="region"
              aria-label="Events"
              tabIndex={0}
              className="relative -mx-1 h-[max(320px,calc(100dvh-300px))] scroll-mt-[300px] scroll-pt-20 overflow-y-auto px-1 md:h-[max(320px,calc(100dvh-372px))]"
            >
              <YearSections
                groups={groups}
                laterLabel={laterLabel}
                linkedId={linkedEvent?.id}
              />
            </div>
          </div>
        </div>
      </Band>
    </>
  );
};

interface YearGroup {
  year: Year;
  events: PublicEvent[];
}

const groupByYear = (events: PublicEvent[]): YearGroup[] => {
  const groups: YearGroup[] = [];
  for (const event of events) {
    const year = toYear(event);
    const last = groups[groups.length - 1];
    if (last?.year === year) last.events.push(event);
    else groups.push({ year, events: [event] });
  }
  return groups;
};

interface YearSectionsProps {
  groups: YearGroup[];
  /** The heading of the years that share the last bar */
  laterLabel: string;
  /** The event that the URL links to */
  linkedId: number | undefined;
}

/** Memoized, because scrolling renders the chart again for every new year */
const YearSections = memo(function YearSections({
  groups,
  laterLabel,
  linkedId,
}: YearSectionsProps) {
  return (
    <>
      {groups.map(({ year, events }) => (
        // The last year fills the container, so that it can reach the top
        <section
          key={year}
          data-year={year}
          aria-labelledby={`year-${year}`}
          className="last:min-h-full"
        >
          <h2
            id={`year-${year}`}
            className="sticky top-0 bg-white pb-4 pt-2 font-serif text-5xl leading-[1.1] md:pt-0"
          >
            {year === 'later' ? laterLabel : year}
            <span className="sr-only">
              , {countLabel(events.length, 'event')}
            </span>
          </h2>
          {events.map((event) => (
            <TimelineEvent
              key={event.id}
              event={event}
              isLinked={event.id === linkedId}
            />
          ))}
        </section>
      ))}
    </>
  );
});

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
}

const TimelineEvent = ({ event, isLinked }: TimelineEventProps) => (
  <article
    data-testid="timeline-event"
    data-event={event.id}
    aria-current={isLinked || undefined}
    className={`flex flex-wrap gap-x-10 gap-y-2 border-t border-rule py-[26px] ${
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
