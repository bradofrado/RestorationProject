import {
  getChartYears,
  getFeaturedEvent,
  getYearRange,
  type PublicEvent,
} from '~/utils/events';
import { getEvents, getTopics } from '~/utils/get-events';
import { countArchives, getSource, groupSources } from '~/utils/sources';
import { DateFormat } from '~/utils/utils';
import { createCategory, createItem, utah } from './fixtures';

const JSP = 'https://www.josephsmithpapers.org/paper-summary';
const HISTORY = `${JSP}/history-circa-summer-1832`;

describe('DateFormat', () => {
  const exact = (date: Date, endDate?: Date) =>
    DateFormat.event({ date, endDate, type: 'EXACT' });

  it('reads the day in UTC', () => {
    expect(exact(utah(1825, 10, 18))).toBe('October 18, 1825');
    expect(exact(new Date('1825-10-18T00:00:00Z'))).toBe('October 18, 1825');
    expect(exact(new Date('1825-10-18T23:59:59Z'))).toBe('October 18, 1825');
  });

  it('shortens ranges', () => {
    const start = utah(1819, 7, 1);
    expect(exact(start, utah(1819, 7, 8))).toBe('July 1 to 8, 1819');
    expect(exact(utah(1819, 6, 28), utah(1819, 7, 2))).toBe(
      'June 28 to July 2, 1819'
    );
    expect(exact(utah(1819, 12, 30), utah(1820, 1, 2))).toBe(
      'December 30, 1819 to January 2, 1820'
    );
    expect(exact(start, start)).toBe('July 1, 1819');
    expect(exact(start, utah(1819, 6, 1))).toBe('July 1, 1819');
  });

  it('marks estimates', () => {
    const date = utah(1825, 11, 1);
    expect(DateFormat.event({ date, type: 'ESTIMATE_MONTH' })).toBe(
      'About November 1825'
    );
    expect(DateFormat.event({ date, type: 'ESTIMATE_YEAR' })).toBe(
      'About 1825'
    );
  });
});

describe('getSource', () => {
  it('looks up the title and archive', () => {
    expect(getSource({ link: `${HISTORY}/4` })).toMatchObject({
      title: 'History, circa summer 1832',
      archive: 'Joseph Smith Papers',
    });
  });

  it('finds links that were saved with HTML entities', () => {
    const link = 'https://babel.hathitrust.org/cgi/pt?id=a&amp;seq=1';
    expect(getSource({ link }).link).toBe(
      'https://babel.hathitrust.org/cgi/pt?id=a&seq=1'
    );
  });

  it('hides a note that repeats the title', () => {
    const link = `${HISTORY}/4`;
    const note = 'History, Circa Summer 1832.';
    expect(getSource({ link, note }).note).toBeUndefined();
    expect(getSource({ link, note: 'Page 4' }).note).toBe('Page 4');
  });

  it('falls back to a short note, once', () => {
    expect(
      getSource({ link: 'https://example.com/a', note: 'A letter' })
    ).toEqual({
      title: 'A letter',
      archive: 'example.com',
      link: 'https://example.com/a',
      note: undefined,
    });
  });

  it('keeps a long note under an untitled item', () => {
    const note = 'x'.repeat(91);
    expect(
      getSource({ link: 'https://www.josephsmithpapers.org/new', note })
    ).toMatchObject({
      title: 'Untitled item',
      archive: 'Joseph Smith Papers',
      note,
    });
  });
});

describe('getEvents', () => {
  const shared = createItem({ id: 1, date: utah(1830), text: 'Shared' });
  const categories = [
    createCategory({
      id: 1,
      name: 'D&C/Revelations',
      items: [shared, createItem({ id: 2, date: null })],
    }),
    createCategory({
      id: 2,
      name: 'Zion',
      items: [shared, createItem({ id: 3, date: utah(1852) })],
    }),
    createCategory({ id: 3, name: 'Empty' }),
  ];
  const events = getEvents(categories);

  it('lists an event in two topics once', () => {
    expect(events.map(({ id }) => id)).toEqual([1, 3]);
    expect(events[0]?.topics.map(({ name }) => name)).toEqual([
      'Revelations',
      'Zion',
    ]);
  });

  it('counts events by topic, most first', () => {
    expect(
      getTopics(categories, events).map(({ name, count }) => [name, count])
    ).toEqual([
      ['Zion', 2],
      ['Revelations', 1],
    ]);
  });

  it('finds the years', () => {
    expect(getYearRange(events)).toEqual({ first: 1830, last: 1852 });
    expect(getChartYears(events)).toHaveLength(16);
    expect(getChartYears([])).toEqual([]);
  });

  it('keeps an event at the end of the year in its year', () => {
    const item = createItem({ date: new Date('1831-01-01T00:30:00Z') });
    expect(getEvents([createCategory({ items: [item] })])[0]?.year).toBe(1831);
  });
});

describe('getFeaturedEvent', () => {
  const event = (id: number, text: string, sources: number): PublicEvent => ({
    id,
    text,
    year: 1830,
    date: '',
    topics: [],
    sources: Array.from({ length: sources }, () => getSource({ link: 'a' })),
  });

  it('picks the most cited short event, the earliest on a tie', () => {
    expect(
      getFeaturedEvent([
        event(1, 'One', 1),
        event(2, 'Two', 2),
        event(3, 'Three', 2),
        event(4, 'D&C 20', 9),
        event(5, 'x'.repeat(330), 9),
      ])?.id
    ).toBe(2);
  });

  it('falls back to the events it would skip', () => {
    expect(getFeaturedEvent([event(4, 'D&C 20', 1)])?.id).toBe(4);
    expect(getFeaturedEvent([])).toBeUndefined();
  });
});

describe('groupSources', () => {
  const events = getEvents([
    createCategory({
      items: [
        createItem({
          id: 1,
          links: [{ link: `${HISTORY}/3` }, { link: `${HISTORY}/4` }],
        }),
        createItem({ id: 2, links: [{ link: `${HISTORY}/4` }] }),
        createItem({
          id: 3,
          date: utah(1826),
          type: 'ESTIMATE_YEAR',
          links: [{ link: 'https://example.com/a' }],
        }),
      ],
    }),
  ]);
  const { documents } = groupSources(events);

  it('groups pages of a document and counts events', () => {
    expect(documents[0]).toMatchObject({
      title: 'History, circa summer 1832',
      events: [
        { id: 1, links: [`${HISTORY}/3`, `${HISTORY}/4`] },
        { id: 2, links: [`${HISTORY}/4`] },
      ],
    });
  });

  it('gives an untitled link its own row', () => {
    expect(documents[1]?.title).toBe('Untitled item cited for about 1826');
  });

  it('keeps the five largest archives', () => {
    expect(
      countArchives(['a', 'a', 'b', 'c', 'd', 'e', 'f', 'g']).map(
        ({ name, count }) => `${name}${count}`
      )
    ).toEqual(['a2', 'b1', 'c1', 'd1', 'e1', 'Other archives2']);
  });
});
