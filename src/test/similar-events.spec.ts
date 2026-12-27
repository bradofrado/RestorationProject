import { getDayRange } from '~/utils/event-date';
import {
  type ComparedEvent,
  findSimilarities,
  getSimilarity,
  simplifyLink,
} from '~/utils/similar-events';

const event = (fields: Partial<ComparedEvent>): ComparedEvent => ({
  date: '1830-04-06',
  endDate: null,
  text: 'The church is organized in Fayette',
  links: ['https://example.com/a'],
  ...fields,
});

describe('findSimilarities', () => {
  const other = { text: 'Oliver buys paper', links: ['https://example.com/b'] };
  const sameLink = { text: other.text };
  const sameText = { links: other.links };

  it.each<[string, Partial<ComparedEvent>, string[]]>([
    ['the same event', {}, ['same link', 'similar text']],
    ['something else that day', other, []],
    [
      'a year later with the link',
      { ...sameLink, date: '1831-04-07' },
      ['same link'],
    ],
    ['longer than a year', { ...sameLink, date: '1831-04-08' }, []],
    [
      '31 days later with the text',
      { ...sameText, date: '1830-05-07' },
      ['similar text'],
    ],
    ['32 days later', { ...sameText, date: '1830-05-08' }, []],
    ['some day that year', { ...sameText, date: '1830' }, ['similar text']],
    ['some day in June', { ...sameText, date: '1830-06' }, []],
    [
      'something that lasted until then',
      { ...sameText, date: '1829-01-01', endDate: '1830-04-01' },
      ['similar text'],
    ],
    ['an unknown day', { ...sameText, date: null }, ['similar text']],
  ])('compares with %s', (_, fields, expected) => {
    expect(findSimilarities(event({}), event(fields))).toEqual(expected);
    expect(findSimilarities(event(fields), event({}))).toEqual(expected);
  });
});

it('ignores small words and endings', () => {
  expect(
    getSimilarity('He translated the plates', 'Translating of plates')
  ).toBe(1);
  expect(getSimilarity('', '')).toBe(0);
});

it.each([
  ['http://www.example.com/a/', 'example.com/a'],
  ['https://example.com/a?b=1#c', 'example.com/a?b=1'],
  ['not a link', 'not a link'],
])('simplifies %s', (link, expected) => {
  expect(simplifyLink(link)).toBe(expected);
});

it.each([
  ['1970-01-01', null, 0, 0],
  ['1970-01', null, 0, 30],
  ['1970', null, 0, 364],
  ['1970-01-02', '1970-01-05', 1, 4],
  ['1969', null, -365, -1],
])('knows which days %s to %s covers', (date, endDate, first, last) => {
  expect(getDayRange(date, endDate)).toEqual({ first, last });
});
