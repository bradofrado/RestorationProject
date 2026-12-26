import { type Source } from './sources';

/** Every event after this year shares the last bar of the timeline */
export const LAST_CHART_YEAR = 1845;
export const DEFAULT_YEAR = 1827;
/** "Joseph obtains the plates with Emma from the hill." */
const FEATURED_EVENT_ID = 91;
const MAX_FEATURED_LENGTH = 330;

export interface Topic {
  id: number;
  name: string;
}

export interface TopicCount extends Topic {
  count: number;
  pageId: string | null;
}

/**
 * An event as the public pages show it. The date is already text, so the server
 * and every browser agree on it.
 */
export interface PublicEvent {
  id: number;
  year: number;
  date: string;
  text: string;
  topics: Topic[];
  sources: Source[];
}

export const hasTopic = (event: PublicEvent, topicId: number | undefined) =>
  topicId === undefined || event.topics.some(({ id }) => id === topicId);

export const getYearRange = (events: PublicEvent[]) => {
  const first = events[0]?.year;
  const last = events[events.length - 1]?.year;
  return first === undefined || last === undefined
    ? undefined
    : { first, last };
};

/** Every year from the first event to 1845, with or without events */
export const getChartYears = (events: PublicEvent[]): number[] => {
  const first = events[0]?.year;
  if (first === undefined) return [];

  return Array.from(
    { length: Math.max(LAST_CHART_YEAR - first + 1, 0) },
    (_, i) => first + i
  );
};

/** The event that stands for its year on the home page */
export const getFeaturedEvent = (
  events: PublicEvent[]
): PublicEvent | undefined => {
  const chosen = events.find(({ id }) => id === FEATURED_EVENT_ID);
  if (chosen) return chosen;

  const short = events.filter(
    ({ text }) => !text.startsWith('D&C') && text.length < MAX_FEATURED_LENGTH
  );
  // The sort is stable, so the earliest event wins a tie
  return (short.length ? short : events)
    .slice()
    .sort((a, b) => b.sources.length - a.sources.length)[0];
};

export const countLabel = (count: number, noun: string) =>
  `${count} ${noun}${count === 1 ? '' : 's'}`;
