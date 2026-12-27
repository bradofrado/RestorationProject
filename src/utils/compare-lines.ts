export interface LineChange {
  before: string | null;
  after: string | null;
}

/** Above this, finding the smallest difference would take too long */
const MAX_COMPARISONS = 4_000_000;

export interface Run {
  isSame: boolean;
  before: string[];
  after: string[];
}

/** Splits two lists into runs that stayed the same and runs that changed */
export const compareItems = (before: string[], after: string[]): Run[] => {
  let start = 0;
  while (start < before.length && before[start] === after[start]) start++;
  let end = 0;
  while (
    end < Math.min(before.length, after.length) - start &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  ) {
    end++;
  }
  const from = before.slice(start, before.length - end);
  const to = after.slice(start, after.length - end);

  const runs: Run[] = [];
  const add = (isSame: boolean, removed: string[], added: string[]) => {
    if (!removed.length && !added.length) return;
    const last = runs[runs.length - 1];
    if (last?.isSame === isSame) {
      last.before.push(...removed);
      last.after.push(...added);
    } else {
      runs.push({ isSame, before: [...removed], after: [...added] });
    }
  };
  const addEnd = () => {
    const same = before.slice(before.length - end);
    add(true, same, same);
    return runs;
  };

  const same = before.slice(0, start);
  add(true, same, same);
  if (from.length * to.length > MAX_COMPARISONS) {
    add(false, from, to);
    return addEnd();
  }

  // How many items from i and j on stay the same
  const width = to.length + 1;
  const counts = new Uint32Array((from.length + 1) * width);
  const at = (i: number, j: number) => counts[i * width + j] ?? 0;
  for (let i = from.length - 1; i >= 0; i--) {
    for (let j = to.length - 1; j >= 0; j--) {
      counts[i * width + j] =
        from[i] === to[j]
          ? at(i + 1, j + 1) + 1
          : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }

  let i = 0;
  let j = 0;
  while (i < from.length || j < to.length) {
    const removed = from[i] ?? '';
    const added = to[j] ?? '';
    if (i < from.length && j < to.length && removed === added) {
      add(true, [removed], [added]);
      i++;
      j++;
    } else if (
      j >= to.length ||
      (i < from.length && at(i + 1, j) >= at(i, j + 1))
    ) {
      add(false, [removed], []);
      i++;
    } else {
      add(false, [], [added]);
      j++;
    }
  }
  return addEnd();
};

/** The changed lines, with what was removed next to what came in its place */
export const compareLines = (before: string[], after: string[]) =>
  compareItems(before, after).flatMap((run): LineChange[] =>
    run.isSame
      ? []
      : Array.from(
          { length: Math.max(run.before.length, run.after.length) },
          (_, i) => ({
            before: run.before[i] ?? null,
            after: run.after[i] ?? null,
          })
        )
  );
