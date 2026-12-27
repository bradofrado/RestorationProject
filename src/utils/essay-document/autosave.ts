export type SaveStatus =
  | { type: 'saved' | 'unsaved' | 'saving' | 'conflict' }
  | { type: 'error'; message: string };

/** Throw this from `save` when a newer version was already saved elsewhere */
export class ConflictError extends Error {}

interface AutosaveOptions<T> {
  /** The revision that was loaded. Each save must be based on the latest one. */
  revision: number;
  /** Saves a value on top of a revision, and gives the new revision */
  save: (value: T, revision: number) => Promise<number>;
  onStatus: (status: SaveStatus) => void;
  delay?: number;
}

/** Saves the latest value after changes stop, with only one save at a time */
export const createAutosave = <T>({
  revision,
  save,
  onStatus,
  delay = 1000,
}: AutosaveOptions<T>) => {
  let pending: { getValue: () => T } | undefined;
  let running: Promise<void> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let status: SaveStatus = { type: 'saved' };

  const setStatus = (next: SaveStatus) => {
    status = next;
    onStatus(next);
  };

  const run = async () => {
    while (pending && status.type !== 'conflict') {
      const current = pending;
      pending = undefined;
      setStatus({ type: 'saving' });
      try {
        revision = await save(current.getValue(), revision);
      } catch (error) {
        // A change made during the save is newer, so keep that one
        pending ??= current;
        setStatus(
          error instanceof ConflictError
            ? { type: 'conflict' }
            : {
                type: 'error',
                message: error instanceof Error ? error.message : String(error),
              }
        );
        return;
      }
      // Typing continued during the save, so wait for it to stop again
      if (pending && timer) {
        setStatus({ type: 'unsaved' });
        return;
      }
    }
    if (status.type === 'saving') setStatus({ type: 'saved' });
  };

  /** Saves now, and finishes when nothing is left to save or it failed */
  const flush = async (): Promise<SaveStatus> => {
    clearTimeout(timer);
    timer = undefined;
    while (running) await running;
    if (pending) {
      running = run().finally(() => (running = undefined));
      await running;
    }
    return status;
  };

  /**
   * Saves everything, then runs an action on the saved revision. Gives undefined
   * when that is not possible, and `onStatus` then tells why.
   */
  const withSaved = async <R>(
    action: (revision: number) => Promise<R>
  ): Promise<R | undefined> => {
    for (;;) {
      let saved = await flush();
      // Typing continued during the save
      while (saved.type === 'unsaved') saved = await flush();
      if (saved.type !== 'saved') return undefined;

      const used = revision;
      try {
        return await action(used);
      } catch (error) {
        if (!(error instanceof ConflictError)) throw error;
        // It can also be this page that saved a newer revision during the action
        await flush();
        if (revision === used) {
          if (status.type === 'saved') setStatus({ type: 'conflict' });
          return undefined;
        }
      }
    }
  };

  return {
    withSaved,
    /**
     * Continues from a newer draft that was loaded. Does nothing and gives false
     * when something here is not saved, or was saved after `from`.
     */
    rebase: (from: number, to: number) => {
      if (pending || running || status.type !== 'saved' || revision !== from) {
        return false;
      }
      revision = to;
      return true;
    },
    change: (getValue: () => T) => {
      pending = { getValue };
      if (status.type === 'conflict') return;
      if (status.type !== 'saving') setStatus({ type: 'unsaved' });
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), delay);
    },
    flush,
  };
};

export type Autosave<T> = ReturnType<typeof createAutosave<T>>;
