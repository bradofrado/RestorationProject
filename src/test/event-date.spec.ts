import {
  formatEventDate,
  getDateType,
  isEventDate,
  toEventDate,
  toStoredDate,
  withDateType,
} from '~/utils/event-date';

describe('stored dates', () => {
  it('are read in UTC, as exactly as they are known', () => {
    // Midnight in Utah, which is how most dates are stored
    const stored = new Date('1825-10-18T06:59:56Z');
    expect(toEventDate(stored)).toBe('1825-10-18');
    expect(toEventDate(stored, 'ESTIMATE_MONTH')).toBe('1825-10');
    expect(toEventDate(stored, 'ESTIMATE_YEAR')).toBe('1825');
    expect(toEventDate(new Date('1831-01-01T00:30:00Z'))).toBe('1831-01-01');
    expect(toEventDate(new Date('1830-12-31T23:59:59Z'))).toBe('1830-12-31');
  });

  it('are written at noon, on the first day when it is not known', () => {
    const write = (date: string) => toStoredDate(date).toISOString();
    expect(write('1830-04-06')).toBe('1830-04-06T12:00:00.000Z');
    expect(write('1830-04')).toBe('1830-04-01T12:00:00.000Z');
    expect(write('1830')).toBe('1830-01-01T12:00:00.000Z');
  });
});

it('tells how exact a date is, and changes that', () => {
  expect(['1830-04-06', '1830-04', '1830', null].map(getDateType)).toEqual([
    'EXACT',
    'ESTIMATE_MONTH',
    'ESTIMATE_YEAR',
    'EXACT',
  ]);
  expect(withDateType('1830-04-06', 'ESTIMATE_MONTH')).toBe('1830-04');
  expect(withDateType('1830-04-06', 'ESTIMATE_YEAR')).toBe('1830');
  expect(withDateType('1830', 'EXACT')).toBe('1830-01-01');
});

it('only accepts real dates', () => {
  const good = ['1830', '1830-04', '1830-04-06', '1828-02-29'];
  const bad = [
    '',
    '183',
    '1830-4-6',
    '1830-13',
    '1830-02-30',
    '1830-00-01',
    '1830-04-06T00:00:00Z',
    '1830-04-',
    'April',
  ];
  expect(good.filter(isEventDate)).toEqual(good);
  expect(bad.filter(isEventDate)).toEqual([]);
});

describe('formatEventDate', () => {
  it('shortens ranges', () => {
    const format = formatEventDate;
    expect(format('1819-07-01', '1819-07-08')).toBe('July 1 to 8, 1819');
    expect(format('1819-06-28', '1819-07-02')).toBe('June 28 to July 2, 1819');
    expect(format('1819-12-30', '1820-01-02')).toBe(
      'December 30, 1819 to January 2, 1820'
    );
    expect(format('1819-07-01', '1819-07-01')).toBe('July 1, 1819');
    expect(format('1819-07-01', '1819-06-01')).toBe('July 1, 1819');
  });

  it('marks estimates', () => {
    expect(formatEventDate('1825-11')).toBe('About November 1825');
    expect(formatEventDate('1825')).toBe('About 1825');
  });
});
