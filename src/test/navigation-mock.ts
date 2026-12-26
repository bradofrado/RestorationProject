import { useMemo, useSyncExternalStore } from 'react';

/** Stands in for next/navigation, reading the URL from jsdom's window */
const listeners = new Set<() => void>();

const pushState = window.history.pushState.bind(window.history);
const replaceState = window.history.replaceState.bind(window.history);
window.history.pushState = (...args) => {
  pushState(...args);
  listeners.forEach((listener) => listener());
};
window.history.replaceState = (...args) => {
  replaceState(...args);
  listeners.forEach((listener) => listener());
};
window.addEventListener('popstate', () =>
  listeners.forEach((listener) => listener())
);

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
// The same object every time, as in Next
const router = { push: setUrl };
export const useRouter = () => router;
