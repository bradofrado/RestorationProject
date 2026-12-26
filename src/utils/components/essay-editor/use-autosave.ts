import { useEffect, useState } from 'react';
import {
  type Autosave,
  createAutosave,
  type SaveStatus,
} from '~/utils/essay-document/autosave';

/** Saves while the page is open, and asks before leaving with unsaved changes */
export const useAutosave = <T>(options: {
  revision: number;
  save: (value: T, revision: number) => Promise<number>;
}): { autosave: Autosave<T>; status: SaveStatus } => {
  const [status, setStatus] = useState<SaveStatus>({ type: 'saved' });
  const [autosave] = useState(() =>
    createAutosave<T>({ ...options, onStatus: setStatus })
  );

  // Links inside the site do not unload the page, so save when they are followed
  useEffect(() => () => void autosave.flush(), [autosave]);

  useEffect(() => {
    if (status.type === 'saved') return;

    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = (e: MouseEvent) => {
      const isBlocked = status.type === 'error' || status.type === 'conflict';
      const link =
        e.target instanceof Element &&
        e.target.closest('a[href]:not([target])');
      if (
        isBlocked &&
        link &&
        !window.confirm('Your last changes are not saved. Leave anyway?')
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', onUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [status]);

  return { autosave, status };
};
