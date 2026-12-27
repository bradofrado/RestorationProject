import { useCallback, useEffect, useRef, useState } from 'react';

/** A year takes over once its heading is this close to the top, in pixels */
const HEADING_OFFSET = 40;
/** Leaves room for the heading of the year, which stays at the top */
const EVENT_OFFSET = 80;
const URL_DELAY = 150;

interface ActiveYearOptions<T> {
  /** The year to open, from the URL or the default */
  target: T;
  /** The year in the URL, if there is one */
  yearParam: T | undefined;
  topicId: number | undefined;
  /** The event to open instead of the start of the year */
  eventId: number | undefined;
}

/**
 * Follows the year at the top of a scrolling container. Each year in it needs a
 * `data-year` attribute, and they must be in order. An event in it needs a
 * `data-event` attribute to be opened.
 */
export const useActiveYear = <T extends string | number>({
  target,
  yearParam,
  topicId,
  eventId,
}: ActiveYearOptions<T>) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [activeYear, setActiveYear] = useState(String(target));
  const activeRef = useRef(activeYear);
  const urlTimer = useRef<ReturnType<typeof setTimeout>>();
  /** Years that scrolling wrote to the URL and that have not come back yet */
  const writtenYears = useRef<string[]>([]);

  /** Where to go once every event is there, if it was not there before */
  const waiting = useRef<() => void>();

  const activate = useCallback((year: string) => {
    activeRef.current = year;
    setActiveYear(year);
  }, []);

  const scrollToYear = useCallback(
    (year: T) => {
      const container = containerRef.current;
      const section = container?.querySelector(`[data-year="${year}"]`);
      if (!container) return;

      clearTimeout(urlTimer.current);
      if (!section) {
        activate(String(year));
        waiting.current = () => scrollToYear(year);
        return;
      }
      waiting.current = undefined;
      container.scrollTop +=
        section.getBoundingClientRect().top -
        container.getBoundingClientRect().top;
      activate(String(year));
    },
    [activate]
  );

  const scrollToEvent = useCallback(
    (id: number) => {
      const container = containerRef.current;
      const event = container?.querySelector(`[data-event="${id}"]`);
      const year = event?.closest<HTMLElement>('[data-year]')?.dataset.year;
      if (!container) return;

      clearTimeout(urlTimer.current);
      if (!event || !year) {
        waiting.current = () => scrollToEvent(id);
        return;
      }
      waiting.current = undefined;
      container.scrollTop +=
        event.getBoundingClientRect().top -
        container.getBoundingClientRect().top -
        EVENT_OFFSET;
      activate(year);
      // On phones the events are below the topics, out of view
      container.scrollIntoView({ block: 'nearest' });
    },
    [activate]
  );

  const onScroll = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;

    const line = container.getBoundingClientRect().top + HEADING_OFFSET;
    const sections = Array.from(
      container.querySelectorAll<HTMLElement>('[data-year]')
    );
    const current =
      sections
        .reverse()
        .find((section) => section.getBoundingClientRect().top <= line) ??
      sections[sections.length - 1];
    const year = current?.dataset.year;
    if (!year || year === activeRef.current) return;

    activate(year);
    clearTimeout(urlTimer.current);
    // Replaces the URL, so that scrolling does not fill up the browser history
    urlTimer.current = setTimeout(() => {
      const url = new URL(window.location.href);
      if (url.searchParams.get('year') === year) return;
      writtenYears.current.push(year);
      url.searchParams.set('year', year);
      // The reader has moved on from the event that a link opened
      url.searchParams.delete('event');
      window.history.replaceState(null, '', url);
    }, URL_DELAY);
  }, [activate]);

  useEffect(() => () => clearTimeout(urlTimer.current), []);

  // Links, topics and the back button move the reader. A year that came from
  // scrolling must not, because the reader may already be further along.
  useEffect(() => {
    if (eventId !== undefined) {
      scrollToEvent(eventId);
      return;
    }
    const index = writtenYears.current.indexOf(String(yearParam));
    if (index >= 0) {
      writtenYears.current.splice(0, index + 1);
    } else {
      scrollToYear(target);
    }
  }, [topicId, yearParam, eventId, target, scrollToYear, scrollToEvent]);

  /** Call this once every event is there */
  const onLoaded = useCallback(() => waiting.current?.(), []);

  return { containerRef, activeYear, scrollToYear, onScroll, onLoaded };
};
