import { compareItems } from './compare-lines';

/** Leaving one of these out, or adding it, does not change what a text says */
const SMALL_WORDS = new Set(['a', 'an', 'the', 'of', 'to']);
/** One letter turns these into a word that says something else */
const EXACT_WORDS = new Set(
  'he she his her him no not now nor never ever man men woman women'.split(' ')
);

/** Without capitals and punctuation, but "can't" is not the same as "can" */
const getWords = (text: string) =>
  (
    text
      .normalize('NFC')
      .toLowerCase()
      .match(/[\p{L}\p{M}\p{N}'’]+/gu) ?? []
  )
    .map((word) => word.replace(/['’]/g, ''))
    .filter(Boolean);

/** Whether one letter was added, removed or replaced, or two swapped places */
const isOneLetterOff = (a: string, b: string) => {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (long.length - short.length > 1) return false;
  let start = 0;
  while (start < short.length && short[start] === long[start]) start++;
  if (short.length < long.length) {
    return short.slice(start) === long.slice(start + 1);
  }
  const isSwapped =
    short[start] === long[start + 1] && short[start + 1] === long[start];
  return (
    short.slice(start + 1) === long.slice(start + 1) ||
    (isSwapped && short.slice(start + 2) === long.slice(start + 2))
  );
};

const isSpellingFix = (before: string, after: string) =>
  before === after ||
  (!/\p{N}/u.test(before + after) &&
    !EXACT_WORDS.has(before) &&
    // "did" and "didn't" are two letters apart, but "can" and "can't" one
    ![before, after].every((word) => /^cant?$/.test(word)) &&
    isOneLetterOff(before, after));

/**
 * Whether the new text says the same as the old one, with typos fixed. It is
 * strict, because a text that says something else needs a source: a word can
 * get one other letter, and a number has to stay as it is.
 */
export const isTypoFix = (before: string, after: string) => {
  const runs = compareItems(getWords(before), getWords(after));
  return runs.every((run, i) => {
    if (run.isSame) return true;
    // Such as "to gether"
    if (run.before.join('') === run.after.join('')) {
      return !/\p{N}/u.test(run.before.join(''));
    }
    if (run.before.length === run.after.length) {
      return run.before.every((word, j) =>
        isSpellingFix(word, run.after[j] ?? '')
      );
    }
    if (run.before.length && run.after.length) return false;

    const previous = runs[i - 1]?.after.slice(-1)[0];
    const next = runs[i + 1]?.after[0];
    const isRepeated = (word: string) =>
      run.before.length === 1 && (word === previous || word === next);
    return [...run.before, ...run.after].every(
      (word) => SMALL_WORDS.has(word) || isRepeated(word)
    );
  });
};
