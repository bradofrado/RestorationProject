export interface LineChange {
  before: string | null;
  after: string | null;
}

/** Above this, finding the smallest difference would take too long */
const MAX_COMPARISONS = 4_000_000;

/** The changed lines, with what was removed next to what came in its place */
export const compareLines = (before: string[], after: string[]) => {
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

  const changes: LineChange[] = [];
  let removed: string[] = [];
  let added: string[] = [];
  const flush = () => {
    for (let i = 0; i < Math.max(removed.length, added.length); i++) {
      changes.push({ before: removed[i] ?? null, after: added[i] ?? null });
    }
    removed = [];
    added = [];
  };

  if (from.length * to.length > MAX_COMPARISONS) {
    [removed, added] = [from, to];
    flush();
    return changes;
  }

  // How many lines from i and j on stay the same
  const width = to.length + 1;
  const same = new Uint32Array((from.length + 1) * width);
  const at = (i: number, j: number) => same[i * width + j] ?? 0;
  for (let i = from.length - 1; i >= 0; i--) {
    for (let j = to.length - 1; j >= 0; j--) {
      same[i * width + j] =
        from[i] === to[j]
          ? at(i + 1, j + 1) + 1
          : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }

  let i = 0;
  let j = 0;
  while (i < from.length || j < to.length) {
    if (i < from.length && j < to.length && from[i] === to[j]) {
      flush();
      i++;
      j++;
    } else if (
      j >= to.length ||
      (i < from.length && at(i + 1, j) >= at(i, j + 1))
    ) {
      removed.push(from[i++] ?? '');
    } else {
      added.push(to[j++] ?? '');
    }
  }
  flush();
  return changes;
};
