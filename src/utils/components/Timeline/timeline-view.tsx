'use client';

import Link from 'next/link';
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
import { getPageUrl } from '~/utils/get-page-url';
import { type EventPage } from '~/utils/types/page';
import { useQueryState } from '../hooks/query-state';
import { Band } from '../public/band';
import { FilterList } from '../public/filter-list';
import { YearChart, type YearBar } from '../public/year-chart';

type Year = number | 'later';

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

  const topic = topics.find(({ id }) => id === topicParam);
  const topicEvents = events.filter((event) => hasTopic(event, topic?.id));

  const range = getYearRange(events);
  const later = getYearRange(
    events.filter(({ year }) => year > LAST_CHART_YEAR)
  );
  const years: Year[] = getChartYears(events);
  if (later) years.push('later');

  const getCount = (year: Year) =>
    topicEvents.filter((event) => toYear(event) === year).length;

  const getSelected = (): Year | undefined => {
    const requested =
      typeof yearParam === 'number' && yearParam > LAST_CHART_YEAR
        ? 'later'
        : yearParam;
    if (requested !== undefined && years.includes(requested)) return requested;

    const first = topicEvents[0];
    return first && (topic || !years.includes(DEFAULT_YEAR))
      ? toYear(first)
      : DEFAULT_YEAR;
  };
  const selected = getSelected();

  if (!range || selected === undefined) {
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

  const index = years.indexOf(selected);
  const hasEvents = (year: Year) => getCount(year) > 0;
  const earlierYear = years.slice(0, index).reverse().find(hasEvents);
  const laterYear = years.slice(index + 1).find(hasEvents);

  const shown = topicEvents.filter((event) => toYear(event) === selected);
  const essay = essays.find(({ id }) => id === topic?.pageId);
  const heading = bars[index]?.label.replace(' to ', '–');

  const onTopic = (id: number | undefined) => {
    // Keeps the year in the URL, which would otherwise follow the topic
    setYear(selected);
    setTopic(id);
  };

  return (
    <>
      <Band className="bg-ink pb-5 pt-8 text-white">
        <h1 className="font-serif text-[34px] leading-[1.15]">
          Timeline, {range.first} to {range.last}
        </h1>
        <YearChart
          bars={bars}
          selected={selected}
          onSelect={setYear}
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
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 pb-4">
              <h2
                aria-live="polite"
                className="font-serif text-5xl leading-[1.1]"
              >
                {heading}
                <span className="sr-only">
                  , {countLabel(shown.length, 'event')}
                </span>
              </h2>
              <div className="flex gap-2">
                <StepButton year={earlierYear} onSelect={setYear}>
                  Earlier
                </StepButton>
                <StepButton year={laterYear} onSelect={setYear}>
                  Later
                </StepButton>
              </div>
            </div>
            {shown.length === 0 && (
              <p className="border-t border-rule py-6 text-[17px]">
                Nothing recorded for this topic here. Try a year with a taller
                bar.
              </p>
            )}
            {shown.map((event) => (
              <TimelineEvent key={event.id} event={event} />
            ))}
          </div>
        </div>
      </Band>
    </>
  );
};

interface StepButtonProps {
  year: Year | undefined;
  onSelect: (year: Year) => void;
  children: string;
}

const StepButton = ({ year, onSelect, children }: StepButtonProps) => (
  <button
    type="button"
    disabled={year === undefined}
    onClick={() => year !== undefined && onSelect(year)}
    className="min-h-[44px] border border-ink px-4 font-medium enabled:hover:bg-tint disabled:border-rule disabled:text-grey"
  >
    {children}
  </button>
);

const TimelineEvent = ({ event }: { event: PublicEvent }) => (
  <article
    data-testid="timeline-event"
    className="flex flex-wrap gap-x-10 gap-y-2 border-t border-rule py-[26px]"
  >
    <div className="flex flex-[1_1_170px] flex-col gap-1">
      <p className="font-semibold text-red">{event.date}</p>
      <p className="text-[15px] leading-tight text-grey">
        {event.topics.map(({ name }) => name).join(', ')}
      </p>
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
