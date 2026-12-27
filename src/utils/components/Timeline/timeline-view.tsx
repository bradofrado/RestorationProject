'use client';

import Link from 'next/link';
import { type ReactNode, useCallback, useMemo } from 'react';
import { type TimelineOverview } from '~/server/dao/timelineDAO';
import { getChartYears, getYearRange, LAST_CHART_YEAR } from '~/utils/events';
import { getEventUrl, getPageUrl } from '~/utils/get-page-url';
import {
  type ChartYear,
  getOpening,
  toChartYear,
} from '~/utils/timeline-opening';
import { useToast } from '../base/toast';
import { useQueryState } from '../hooks/query-state';
import { Band } from '../public/band';
import { FilterList } from '../public/filter-list';
import { YearChart, type YearBar } from '../public/year-chart';
import { TimelineListContext } from './timeline-events';
import { useActiveYear } from './use-active-year';

/** Room for the chart above the events, the same as `scroll-mt` below */
const CHART_HEIGHT = 300;

type TimelineViewProps = TimelineOverview & {
  /** `TimelineEvents`, which can arrive later than the rest */
  children: ReactNode;
};

const getRangeLabel = (
  { first, last }: { first: number; last: number },
  separator: string
) => (first === last ? String(first) : `${first}${separator}${last}`);

const getTick = (year: number, hasLaterBar: boolean) =>
  // The label of the last bar needs the space next to 1845
  year % 5 === 0 && !(hasLaterBar && year === LAST_CHART_YEAR)
    ? String(year)
    : undefined;

export const TimelineView = ({
  entries,
  topics,
  essays,
  children,
}: TimelineViewProps) => {
  const [yearParam, setYear] = useQueryState<ChartYear>({ key: 'year' });
  const [topicParam, setTopic] = useQueryState<number>({ key: 'topic' });
  const [eventParam, setEvent] = useQueryState<number>({ key: 'event' });

  const {
    topic,
    year: target,
    linkedId,
    inTopic,
    startId,
  } = useMemo(
    () =>
      getOpening(entries, topics, {
        year: yearParam,
        topic: topicParam,
        event: eventParam,
      }),
    [entries, topics, yearParam, topicParam, eventParam]
  );
  const topicId = topic?.id;

  const range = getYearRange(entries);
  const later = getYearRange(
    entries.filter(({ year }) => year > LAST_CHART_YEAR)
  );
  const years: ChartYear[] = getChartYears(entries);
  if (later) years.push('later');
  const laterLabel = later ? getRangeLabel(later, '–') : '';

  const getCount = (year: ChartYear) =>
    inTopic.filter((entry) => toChartYear(entry.year) === year).length;

  const { containerRef, activeYear, scrollToYear, onScroll, onLoaded } =
    useActiveYear({
      target,
      yearParam,
      topicId,
      eventId: linkedId,
    });
  const selected = years.find((year) => String(year) === activeYear) ?? target;

  const { toast, showToast } = useToast();
  const onCopyLink = useCallback(
    async (eventId: number) => {
      try {
        await navigator.clipboard.writeText(
          new URL(getEventUrl(eventId), window.location.origin).href
        );
        showToast('Copied link');
      } catch {
        showToast('Could not copy the link');
      }
    },
    [showToast]
  );

  // Stays the same while scrolling, so that the events are not drawn again
  const list = useMemo(
    () => ({
      containerRef,
      topicId,
      linkedId,
      startId,
      laterLabel,
      onLoaded,
      onCopyLink: (id: number) => void onCopyLink(id),
    }),
    [containerRef, topicId, linkedId, startId, laterLabel, onLoaded, onCopyLink]
  );

  if (!range) {
    return (
      <Band className="py-9">
        <h1 className="font-serif text-[34px]">Timeline</h1>
        <p className="mt-4">There are no events yet.</p>
      </Band>
    );
  }

  const bars = years.map((year): YearBar<ChartYear> => {
    const count = getCount(year);
    if (year === 'later' && later) {
      return {
        value: year,
        label: getRangeLabel(later, ' to '),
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

  const onYear = (year: ChartYear) => {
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
              { value: undefined, name: 'All topics', count: entries.length },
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
              <TimelineListContext.Provider value={list}>
                {children}
              </TimelineListContext.Provider>
            </div>
          </div>
        </div>
      </Band>
      {toast}
    </>
  );
};
