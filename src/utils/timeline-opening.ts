import {
  DEFAULT_YEAR,
  getChartYears,
  LAST_CHART_YEAR,
  type TopicCount,
} from './events';

/** An event on the timeline, without what takes long to send */
export interface TimelineEntry {
  id: number;
  year: number;
  topicIds: number[];
}

/** A year of the chart. Everything after 1845 shares the last bar. */
export type ChartYear = number | 'later';

export const toChartYear = (year: number): ChartYear =>
  year > LAST_CHART_YEAR ? 'later' : year;

export const isInTopic = (
  { topicIds }: TimelineEntry,
  topicId: number | undefined
) => topicId === undefined || topicIds.includes(topicId);

/** What the URL asks for. None of it has to exist. */
export interface TimelineParams {
  year?: ChartYear;
  topic?: number;
  event?: number;
}

/**
 * Where the timeline opens. The server uses this to send those events first,
 * and the browser to scroll there, so both have to agree.
 */
export const getOpening = (
  entries: TimelineEntry[],
  topics: TopicCount[],
  { year: yearParam, topic: topicParam, event: eventParam }: TimelineParams
) => {
  const linked = entries.find(({ id }) => id === eventParam);
  const requested = topics.find(({ id }) => id === topicParam);
  // A link to an event has to show it, even if its topics changed since
  const topic =
    linked && !isInTopic(linked, requested?.id) ? undefined : requested;
  const inTopic = entries.filter((entry) => isInTopic(entry, topic?.id));

  const getYear = (): ChartYear => {
    if (linked) return toChartYear(linked.year);
    const filled = new Set(inTopic.map(({ year }) => toChartYear(year)));
    const years: ChartYear[] = getChartYears(entries);
    if (entries.some(({ year }) => year > LAST_CHART_YEAR)) years.push('later');

    const wanted =
      typeof yearParam === 'number' ? toChartYear(yearParam) : yearParam;
    const isKnown = wanted !== undefined && years.includes(wanted);
    const [first] = inTopic;
    const firstYear = first ? toChartYear(first.year) : DEFAULT_YEAR;
    if (!isKnown && topic) return firstYear;

    // A year without events opens the next one that has some
    const start = years.indexOf(isKnown ? wanted : DEFAULT_YEAR);
    const last = inTopic[inTopic.length - 1];
    return (
      years.slice(Math.max(start, 0)).find((year) => filled.has(year)) ??
      (last ? toChartYear(last.year) : firstYear)
    );
  };

  const year = getYear();
  return {
    topic,
    year,
    linkedId: linked?.id,
    inTopic,
    /** The first event that the reader sees */
    startId:
      linked?.id ?? inTopic.find((x) => toChartYear(x.year) === year)?.id,
  };
};
