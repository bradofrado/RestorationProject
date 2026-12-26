import userEvent from '@testing-library/user-event';
import { QueryStateProvider } from '~/utils/components/hooks/query-state';
import { TimelineView } from '~/utils/components/Timeline/timeline-view';
import { getEvents, getTopics } from '~/utils/get-events';
import { createCategory, createItem, utah } from './fixtures';
import { setUrl } from './navigation-mock';
import { act, fireEvent, render, screen, waitFor, within } from './util';

jest.mock('next/navigation', () =>
  jest.requireActual<typeof import('./navigation-mock')>('./navigation-mock')
);

const plates = createItem({
  date: utah(1827, 9, 22),
  text: 'Joseph obtains the plates',
  links: [
    { link: 'https://example.com/a', note: 'A letter' },
    { link: 'https://example.com/b' },
  ],
});
const categories = [
  createCategory({
    id: 1,
    name: 'Book of Mormon',
    pageId: 'essay',
    items: [plates, createItem({ date: utah(1829), text: 'Translation' })],
  }),
  createCategory({
    id: 2,
    name: 'Zion',
    items: [
      plates,
      createItem({ date: utah(1831), text: 'Missouri' }),
      createItem({ date: utah(1852), text: 'Announcement' }),
      createItem({ date: utah(1883), text: 'Interview' }),
    ],
  }),
  createCategory({
    id: 3,
    name: 'Temple',
    items: [createItem({ date: utah(1836), text: 'Kirtland' })],
  }),
];

const renderTimeline = (url = '/timeline') => {
  setUrl(url);
  const events = getEvents(categories);
  render(
    <QueryStateProvider>
      <TimelineView
        events={events}
        topics={getTopics(categories, events)}
        essays={[{ id: 'essay', title: 'The plates', url: 'plates' }]}
      />
    </QueryStateProvider>
  );
  return userEvent.setup();
};

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const getTexts = () =>
  screen
    .queryAllByTestId('timeline-event')
    .map((event) => event.querySelector('.font-serif')?.textContent);

const allTexts = [
  'Joseph obtains the plates',
  'Translation',
  'Missouri',
  'Kirtland',
  'Announcement',
  'Interview',
];
const events = () => screen.getByRole('region', { name: 'Events' });
const scrollTo = (top: number) =>
  fireEvent.scroll(events(), { target: { scrollTop: top } });
/**
 * Waits for the browser to go back, however long that takes. A time limit fails
 * when the computer is busy, as it sometimes is in CI.
 */
const goBack = () =>
  act(
    () =>
      new Promise<void>((resolve) => {
        window.addEventListener('popstate', () => resolve(), { once: true });
        window.history.back();
      })
  );
/** The label of the highlighted bar */
const highlighted = () =>
  screen
    .getAllByRole('button', { pressed: true })
    .map((bar) => bar.getAttribute('aria-label'))
    .filter(Boolean);

// jsdom has no layout, so give every year a height of 1000 pixels
const YEAR_HEIGHT = 1000;
beforeEach(() => {
  jest
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: HTMLElement) {
      const parent = this.parentElement;
      const top =
        this.dataset.year && parent
          ? Array.from(parent.children).indexOf(this) * YEAR_HEIGHT -
            parent.scrollTop
          : 0;
      return { top } as DOMRect;
    });
});
afterEach(() => jest.restoreAllMocks());

describe('<TimelineView/>', () => {
  it('shows every year with events and starts on 1827', () => {
    renderTimeline();
    expect(getTexts()).toEqual(allTexts);
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((x) => x.textContent)
    ).toEqual([
      'Topics',
      '1827, 1 event',
      '1829, 1 event',
      '1831, 1 event',
      '1836, 1 event',
      '1852–1883, 2 events',
    ]);
    expect(highlighted()).toEqual(['1827, 1 event']);
    expect(button(/All topics/)).toHaveTextContent('6');
    expect(screen.queryByRole('button', { name: 'Later' })).toBeNull();
  });

  it('shows the date, topics and every source', () => {
    renderTimeline();
    const event = within(
      screen.getAllByTestId('timeline-event')[0] as HTMLElement
    );
    expect(event.getByText('September 22, 1827')).toBeInTheDocument();
    expect(event.getByText('Book of Mormon, Zion')).toBeInTheDocument();
    expect(
      event.getAllByRole('link').map((link) => link.getAttribute('href'))
    ).toEqual(['https://example.com/a', 'https://example.com/b']);
  });

  it('highlights the year that is scrolled to', async () => {
    renderTimeline();
    const entries = window.history.length;
    scrollTo(YEAR_HEIGHT + 200);
    expect(highlighted()).toEqual(['1829, 1 event']);
    scrollTo(4 * YEAR_HEIGHT);
    expect(highlighted()).toEqual(['1852 to 1883, 2 events']);
    scrollTo(2 * YEAR_HEIGHT);
    expect(highlighted()).toEqual(['1831, 1 event']);

    await waitFor(() => expect(window.location.search).toBe('?year=1831'));
    expect(window.history.length).toBe(entries);
    // The new URL does not move the reader
    expect(events().scrollTop).toBe(2 * YEAR_HEIGHT);
  });

  it('scrolls to the year of a bar, with one bar for the years after 1845', async () => {
    const user = renderTimeline();
    await user.click(button('1852 to 1883, 2 events'));
    expect(events().scrollTop).toBe(4 * YEAR_HEIGHT);
    expect(highlighted()).toEqual(['1852 to 1883, 2 events']);
    expect(window.location.search).toBe('?year=later');
    expect(button('1828, 0 events')).toBeDisabled();
  });

  it('returns to the earlier year with the back button', async () => {
    const user = renderTimeline('/timeline?year=1829');
    expect(events().scrollTop).toBe(YEAR_HEIGHT);
    await user.click(button('1836, 1 event'));
    expect(events().scrollTop).toBe(3 * YEAR_HEIGHT);
    await goBack();
    expect(events().scrollTop).toBe(YEAR_HEIGHT);
    expect(highlighted()).toEqual(['1829, 1 event']);
  });

  it('keeps the year when the topic changes', async () => {
    const user = renderTimeline('/timeline?year=1831');
    await user.click(button(/Zion/));
    expect(window.location.search).toBe('?year=1831&topic=2');
    expect(getTexts()).toEqual([
      'Joseph obtains the plates',
      'Missouri',
      'Announcement',
      'Interview',
    ]);
    expect(highlighted()).toEqual(['1831, 1 event']);
    expect(events().scrollTop).toBe(YEAR_HEIGHT);
  });

  it('opens the next year with events when the topic has none', async () => {
    const user = renderTimeline();
    await user.click(button(/Temple/));
    expect(getTexts()).toEqual(['Kirtland']);
    expect(highlighted()).toEqual(['1836, 1 event']);
  });

  it('opens the first year of a topic when the URL has no year', () => {
    renderTimeline('/timeline?topic=3');
    expect(highlighted()).toEqual(['1836, 1 event']);
  });

  it('links to the essay of the topic', () => {
    renderTimeline('/timeline?topic=1');
    expect(
      screen.getByRole('link', { name: 'Read the essay: The plates' })
    ).toHaveAttribute('href', '/essays/plates');
  });

  it.each([
    '?condensed=true&filteredCategories=[1,2]&selectedIndex=4',
    '?year=1700&topic=99',
    '?year=nonsense',
  ])('opens on 1827 with %s', (search) => {
    renderTimeline(`/timeline${search}`);
    expect(highlighted()).toEqual(['1827, 1 event']);
  });
});
