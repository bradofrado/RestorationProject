import { useCallback, useEffect, useRef, useState } from 'react';

/** A year takes over once its heading is this close to the top, in pixels */
const HEADING_OFFSET = 40;
const URL_DELAY = 150;

interface ActiveYearOptions<T> {
  /** The year to open, from the URL or the default */
  target: T;
  /** The year in the URL, if there is one */
  yearParam: T | undefined;
  topicId: number | undefined;
}

/**
 * Follows the year at the top of a scrolling container. Each year in it needs a
 * `data-year` attribute, and they must be in order.
 */
export const useActiveYear = <T extends string | number>({
  target,
  yearParam,
  topicId,
}: ActiveYearOptions<T>) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [activeYear, setActiveYear] = useState(String(target));
  const activeRef = useRef(activeYear);
  const urlTimer = useRef<ReturnType<typeof setTimeout>>();
  /** Years that scrolling wrote to the URL and that have not come back yet */
  const writtenYears = useRef<string[]>([]);

  const activate = useCallback((year: string) => {
    activeRef.current = year;
    setActiveYear(year);
  }, []);

  const scrollToYear = useCallback(
    (year: T) => {
      const container = containerRef.current;
      const section = container?.querySelector(`[data-year="${year}"]`);
      if (!container || !section) return;

      clearTimeout(urlTimer.current);
      container.scrollTop +=
        section.getBoundingClientRect().top -
        container.getBoundingClientRect().top;
      activate(String(year));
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
      window.history.replaceState(null, '', url);
    }, URL_DELAY);
  }, [activate]);

  useEffect(() => () => clearTimeout(urlTimer.current), []);

  // Links, topics and the back button move the reader. A year that came from
  // scrolling must not, because the reader may already be further along.
  useEffect(() => {
    const index = writtenYears.current.indexOf(String(yearParam));
    if (index >= 0) {
      writtenYears.current.splice(0, index + 1);
    } else {
      scrollToYear(target);
    }
  }, [topicId, yearParam, target, scrollToYear]);

  return { containerRef, activeYear, scrollToYear, onScroll };
};
