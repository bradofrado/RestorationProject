import { getDayRange } from './event-date';

/** What decides whether two events may be the same one */
export interface ComparedEvent {
  date: string | null;
  endDate: string | null;
  text: string;
  links: string[];
}

const DAYS_WITH_SAME_LINK = 366;
const DAYS_WITH_SIMILAR_TEXT = 31;
/** How much of the words have to be shared, from 0 to 1 */
const SIMILAR = 0.5;
/** So that "translates" and "translated" are the same word */
const STEM_LENGTH = 6;

const COMMON_WORDS = new Set(
  'a an and as at by for from had has he her him his in is it its of on or she that the their they this to was were which who with'.split(
    ' '
  )
);

/** The same page, however its address is written */
export const simplifyLink = (link: string) => {
  try {
    const { hostname, pathname, search } = new URL(link);
    return `${hostname.replace(/^www\./, '')}${pathname.replace(
      /\/+$/,
      ''
    )}${search}`;
  } catch {
    return link.trim();
  }
};

const getWords = (text: string) =>
  new Set(
    (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
      .filter((word) => !COMMON_WORDS.has(word))
      .map((word) => word.slice(0, STEM_LENGTH))
  );

/** How much of their words two texts share, from 0 to 1 */
export const getSimilarity = (a: string, b: string) => {
  const [first, second] = [getWords(a), getWords(b)];
  const shared = Array.from(first).filter((word) => second.has(word)).length;
  return shared && (2 * shared) / (first.size + second.size);
};

/** The least possible, since "1830" can be any day of that year */
const getDaysApart = (a: ComparedEvent, b: ComparedEvent) => {
  // An event without a date can be from any time
  if (!a.date || !b.date) return 0;
  const [first, second] = [
    getDayRange(a.date, a.endDate),
    getDayRange(b.date, b.endDate),
  ];
  return Math.max(0, second.first - first.last, first.first - second.last);
};

export type Similarity = 'same link' | 'similar text';

/** Why two events may be the same one. Empty when they are not. */
export const findSimilarities = (
  a: ComparedEvent,
  b: ComparedEvent
): Similarity[] => {
  const days = getDaysApart(a, b);
  const links = new Set(a.links.map(simplifyLink));
  const similarities: Similarity[] = [];
  if (
    days <= DAYS_WITH_SAME_LINK &&
    b.links.some((link) => links.has(simplifyLink(link)))
  ) {
    similarities.push('same link');
  }
  if (
    days <= DAYS_WITH_SIMILAR_TEXT &&
    getSimilarity(a.text, b.text) >= SIMILAR
  ) {
    similarities.push('similar text');
  }
  return similarities;
};
