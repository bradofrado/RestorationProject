import {
  ConflictError,
  createAutosave,
  type SaveStatus,
} from '~/utils/essay-document/autosave';

const setup = (save: (value: string, revision: number) => Promise<number>) => {
  const statuses: SaveStatus['type'][] = [];
  const mock = jest.fn(save);
  const autosave = createAutosave<string>({
    revision: 0,
    save: mock,
    onStatus: ({ type }) => statuses.push(type),
  });
  return { autosave, save: mock, statuses };
};
const next = (_: string, revision: number) => Promise.resolve(revision + 1);

describe('createAutosave', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('saves once after changes stop', async () => {
    const { autosave, save, statuses } = setup(next);
    autosave.change(() => 'a');
    await jest.advanceTimersByTimeAsync(900);
    autosave.change(() => 'ab');
    await jest.advanceTimersByTimeAsync(900);
    expect(save).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(100);
    expect(save.mock.calls).toEqual([['ab', 0]]);
    expect(statuses).toEqual(['unsaved', 'unsaved', 'saving', 'saved']);
  });

  it('runs one save at a time, each on the latest revision', async () => {
    let running = 0;
    const { autosave, save, statuses } = setup(async (_, revision) => {
      expect(++running).toBe(1);
      await new Promise((resolve) => setTimeout(resolve, 3000));
      running--;
      return revision + 1;
    });
    autosave.change(() => 'a');
    await jest.advanceTimersByTimeAsync(1500);
    autosave.change(() => 'b');
    await jest.advanceTimersByTimeAsync(10_000);
    expect(save.mock.calls).toEqual([
      ['a', 0],
      ['b', 1],
    ]);
    expect(statuses[statuses.length - 1]).toBe('saved');
  });

  it('keeps a change that failed, and saves it on retry', async () => {
    const { autosave, save } = setup(next);
    save.mockRejectedValueOnce(new Error('Offline'));
    autosave.change(() => 'a');
    expect(await autosave.flush()).toEqual({
      type: 'error',
      message: 'Offline',
    });
    expect(await autosave.flush()).toEqual({ type: 'saved' });
    expect(save).toHaveBeenLastCalledWith('a', 0);
  });

  it('stops saving after a conflict', async () => {
    const { autosave, save } = setup(() => Promise.reject(new ConflictError()));
    autosave.change(() => 'a');
    expect(await autosave.flush()).toEqual({ type: 'conflict' });
    autosave.change(() => 'b');
    await jest.advanceTimersByTimeAsync(5000);
    expect(await autosave.flush()).toEqual({ type: 'conflict' });
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('finishes a waiting change when flushed', async () => {
    const { autosave, save } = setup(next);
    autosave.change(() => 'a');
    expect(await autosave.flush()).toEqual({ type: 'saved' });
    await jest.advanceTimersByTimeAsync(5000);
    expect(save).toHaveBeenCalledTimes(1);
  });

  describe('withSaved', () => {
    it('saves first, then uses the new revision', async () => {
      const { autosave, save } = setup(next);
      autosave.change(() => 'a');
      const action = jest.fn((revision: number) => Promise.resolve(revision));
      expect(await autosave.withSaved(action)).toBe(1);
      expect(save).toHaveBeenCalledTimes(1);
    });

    it('does nothing when the save fails', async () => {
      const { autosave } = setup(() => Promise.reject(new Error('Offline')));
      autosave.change(() => 'a');
      const action = jest.fn();
      expect(await autosave.withSaved(action)).toBeUndefined();
      expect(action).not.toHaveBeenCalled();
    });

    it('tries again when this page saved something newer meanwhile', async () => {
      const { autosave } = setup(next);
      const action = jest.fn((revision: number) => {
        if (revision > 0) return Promise.resolve(revision);
        autosave.change(() => 'typed during the action');
        return Promise.reject(new ConflictError());
      });
      expect(await autosave.withSaved(action)).toBe(1);
      expect(action).toHaveBeenCalledTimes(2);
    });

    it('reports a change made somewhere else', async () => {
      const { autosave, statuses } = setup(next);
      const conflict = () => Promise.reject(new ConflictError());
      expect(await autosave.withSaved(conflict)).toBeUndefined();
      expect(statuses).toEqual(['conflict']);
    });
  });

  it('continues from a newer draft only when nothing is unsaved', async () => {
    const { autosave, save } = setup(next);
    expect(autosave.rebase(0, 5)).toBe(true);
    autosave.change(() => 'a');
    expect(autosave.rebase(5, 6)).toBe(false);
    await autosave.flush();
    expect(save.mock.calls).toEqual([['a', 5]]);
    // The draft that was loaded is older than what was saved since
    expect(autosave.rebase(5, 7)).toBe(false);
    expect(autosave.rebase(6, 7)).toBe(true);
  });
});
