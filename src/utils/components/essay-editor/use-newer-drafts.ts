import { useEffect, useRef } from 'react';

const CHECK_EVERY = 15_000;

/** Runs `check` every 15 seconds and when the window gets focus, one at a time */
export const useNewerDrafts = (check: () => Promise<void>) => {
  const latest = useRef(check);
  useEffect(() => {
    latest.current = check;
  });

  useEffect(() => {
    let isRunning = false;
    const run = async () => {
      if (isRunning || document.visibilityState === 'hidden') return;
      isRunning = true;
      try {
        await latest.current();
      } catch {
        // Such as no connection. Saving tells about that, and this tries again.
      }
      isRunning = false;
    };
    const onFocus = () => void run();
    const timer = setInterval(onFocus, CHECK_EVERY);
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, []);
};

/** A window or field of the editor can hold something that is not in the draft */
export const isFillingIn = () => {
  const field = document.activeElement;
  return (
    !!document.querySelector('[role=dialog]') ||
    // The fields above the editor stay as they are
    (!!field?.matches('input, textarea, select') && !field.closest('details'))
  );
};
