import { useMemo, useSyncExternalStore } from 'react';

/** Stands in for next/navigation, reading the URL from jsdom's window */
const listeners = new Set<() => void>();

const pushState = window.history.pushState.bind(window.history);
window.history.pushState = (...args) => {
  pushState(...args);
  listeners.forEach((listener) => listener());
};

export const setUrl = (url: string) => window.history.pushState(null, '', url);

export const useSearchParams = () => {
  const search = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => window.location.search
  );
  return useMemo(() => new URLSearchParams(search), [search]);
};

export const usePathname = () => window.location.pathname;
export const useRouter = () => ({ push: setUrl });
