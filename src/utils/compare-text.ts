import { compareItems, type Run } from './compare-lines';

export interface TextPart {
  text: string;
  isChanged: boolean;
}

/** Below these, marking single letters is harder to read than marking it all */
const MIN_SAME_IN_WORD = 0.5;
const MIN_SAME_IN_WORDS = 0.8;
const MIN_SAME_IN_TEXT = 0.4;

const getWords = (text: string) =>
  text.match(/\s+|[\p{L}\p{M}\p{N}]+|[^\s\p{L}\p{M}\p{N}]/gu) ?? [];
/** Keeps accents with their letter */
const getLetters = (text: string) => text.match(/\P{M}\p{M}*|\p{M}+/gu) ?? [];

const countSame = (runs: Run[]) =>
  runs
    .filter(({ isSame }) => isSame)
    .reduce((sum, { before }) => sum + before.join('').length, 0);

/** The letters that changed, when most of the letters stayed */
const compareLetters = (run: Run): Run[] => {
  const before = run.before.join('');
  const after = run.after.join('');
  if (run.isSame || !before || !after) return [run];

  const runs = compareItems(getLetters(before), getLetters(after));
  const same = (2 * countSame(runs)) / (before.length + after.length);
  const isOneWord = !/\s/.test(before + after);
  return same >= (isOneWord ? MIN_SAME_IN_WORD : MIN_SAME_IN_WORDS)
    ? runs
    : [run];
};

const getParts = (runs: Run[], side: 'before' | 'after') => {
  const parts: TextPart[] = [];
  for (const run of runs) {
    const text = run[side].join('');
    const last = parts[parts.length - 1];
    if (!text) continue;
    if (last?.isChanged === !run.isSame) last.text += text;
    else parts.push({ text, isChanged: !run.isSame });
  }
  return parts;
};

/** Both texts in parts, which say what was removed and what was added */
export const compareText = (before: string, after: string) => {
  let runs = compareItems(getWords(before), getWords(after));
  const shortest = Math.min(before.length, after.length);
  runs = runs.flatMap(compareLetters);
  if (countSame(runs) < shortest * MIN_SAME_IN_TEXT) {
    runs = [{ isSame: false, before: [before], after: [after] }];
  }
  return { before: getParts(runs, 'before'), after: getParts(runs, 'after') };
};
