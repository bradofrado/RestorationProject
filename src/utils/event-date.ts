import { type TimelineDateType } from '@prisma/client';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';

dayjs.extend(utc);

/**
 * Outside the database, a date is `1830-04-06`, `1830-04` or `1830`. The length
 * says how exact it is. This is the only file that turns stored dates into
 * these strings, and back.
 */
type EventDate = string;

const LENGTHS = { EXACT: 10, ESTIMATE_MONTH: 7, ESTIMATE_YEAR: 4 } as const;

const firstDay = (date: EventDate) => `${date}-01-01`.slice(0, LENGTHS.EXACT);

/** How the text is stored. Undated events have a type too, which is not used. */
export const getDateType = (date: EventDate | null): TimelineDateType => {
  switch (date?.length) {
    case LENGTHS.ESTIMATE_YEAR:
      return 'ESTIMATE_YEAR';
    case LENGTHS.ESTIMATE_MONTH:
      return 'ESTIMATE_MONTH';
    default:
      return 'EXACT';
  }
};

/** Makes a date more or less exact, using the first day when it is not known */
export const withDateType = (date: EventDate, type: TimelineDateType) =>
  firstDay(date).slice(0, LENGTHS[type]);

/**
 * Reads in UTC. The site has stored midnight in Utah (06:59:56Z), and now
 * stores noon, so the day would otherwise depend on the reader's time zone.
 */
export const toEventDate = (
  stored: Date,
  type: TimelineDateType = 'EXACT'
): EventDate => stored.toISOString().slice(0, LENGTHS[type]);

/** Noon in UTC, which older code in American time zones reads as the same day */
export const toStoredDate = (date: EventDate) =>
  new Date(`${firstDay(date)}T12:00:00Z`);

/** Whether this is a real day, month or year, written the right way */
export const isEventDate = (date: string) => {
  if (!/^\d{4}(-\d{2}){0,2}$/.test(date)) return false;
  const stored = toStoredDate(date);
  return (
    !Number.isNaN(stored.getTime()) && toEventDate(stored) === firstDay(date)
  );
};

const MILLISECONDS_A_DAY = 86_400_000;
const UNITS = {
  EXACT: 'day',
  ESTIMATE_MONTH: 'month',
  ESTIMATE_YEAR: 'year',
} as const;

/** The first and last day it may have happened on, counted from 1970 */
export const getDayRange = (
  date: EventDate,
  endDate: EventDate | null = null
) => {
  const toDay = (moment: dayjs.Dayjs) =>
    Math.floor(moment.valueOf() / MILLISECONDS_A_DAY);
  const start = dayjs.utc(firstDay(date));
  const end = dayjs.utc(firstDay(endDate ?? date));
  return {
    first: toDay(start),
    last: toDay(end.endOf(UNITS[getDateType(endDate ?? date)])),
  };
};

export const getYear = (date: EventDate) =>
  Number(date.slice(0, LENGTHS.ESTIMATE_YEAR));

/** Today, where the person is */
export const getToday = (): EventDate => dayjs().format('YYYY-MM-DD');

const formatRange = (date: EventDate, endDate: EventDate | null) => {
  const start = dayjs.utc(date);
  if (!endDate || endDate <= date) return start.format('MMMM D, YYYY');

  const end = dayjs.utc(endDate);
  if (!start.isSame(end, 'year')) {
    return `${start.format('MMMM D, YYYY')} to ${end.format('MMMM D, YYYY')}`;
  }
  return start.isSame(end, 'month')
    ? `${start.format('MMMM D')} to ${end.format('D, YYYY')}`
    : `${start.format('MMMM D')} to ${end.format('MMMM D, YYYY')}`;
};

/** Formats an event's date as precisely as it is known */
export const formatEventDate = (
  date: EventDate,
  endDate: EventDate | null = null
) => {
  switch (getDateType(date)) {
    case 'ESTIMATE_MONTH':
      return `About ${dayjs.utc(firstDay(date)).format('MMMM YYYY')}`;
    case 'ESTIMATE_YEAR':
      return `About ${date}`;
    default:
      return formatRange(date, endDate);
  }
};
