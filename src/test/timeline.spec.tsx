import userEvent from '@testing-library/user-event';
import { QueryStateProvider } from '~/utils/components/hooks/query-state';
import { TimelineEvents } from '~/utils/components/Timeline/timeline-events';
import { TimelineView } from '~/utils/components/Timeline/timeline-view';
import { type PublicEvent } from '~/utils/events';
import { getEvents, getTopics } from '~/utils/get-events';
import { createCategory, createItem } from './fixtures';
import { setUrl } from './navigation-mock';
import { act, fireEvent, render, screen, waitFor, within } from './util';

jest.mock('next/navigation', () =>
  jest.requireActual<typeof import('./navigation-mock')>('./navigation-mock')
);

const plates = createItem({
  date: '1827-09-22',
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
    items: [plates, createItem({ date: '1829-01-01', text: 'Translation' })],
  }),
  createCategory({
    id: 2,
    name: 'Zion',
    items: [
      plates,
      createItem({ date: '1831-01-01', text: 'Missouri' }),
      createItem({ date: '1852-01-01', text: 'Announcement' }),
      createItem({ date: '1883-01-01', text: 'Interview' }),
    ],
  }),
  createCategory({
    id: 3,
    name: 'Temple',
    items: [createItem({ date: '1836-01-01', text: 'Kirtland' })],
  }),
];

const allEvents = getEvents(categories);
/** With only some of the events, until the function it returns is called */
const renderTimeline = (url = '/timeline', first?: PublicEvent[]) => {
  setUrl(url);
  const view = (list: React.ReactNode) => (
    <QueryStateProvider>
      <TimelineView
        entries={allEvents.map(({ id, year, topics }) => ({
          id,
          year,
          topicIds: topics.map((topic) => topic.id),
        }))}
        topics={getTopics(categories, allEvents)}
        essays={[{ id: 'essay', title: 'The plates', url: 'plates' }]}
      >
        {list}
      </TimelineView>
    </QueryStateProvider>
  );
  const all = <TimelineEvents key="all" events={allEvents} />;
  const { rerender } = render(
    view(first ? <TimelineEvents key="first" events={first} isPartial /> : all)
  );
  return Object.assign(userEvent.setup(), {
    loadAll: () => rerender(view(all)),
  });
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
      const getIndex = () =>
        Array.from(parent?.children ?? [])
          .filter((x) => !(x as HTMLElement).hidden && !x.matches('.hidden'))
          .indexOf(this);
      const top =
        this.dataset.year && parent
          ? getIndex() * YEAR_HEIGHT - parent.scrollTop
          : this.dataset.event && parent
          ? parent.getBoundingClientRect().top + getIndex() * 100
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

  describe('while only the first events are there', () => {
    const [, translation, missouri, kirtland] = allEvents;
    const first = [translation, missouri].flatMap((x) => x ?? []);

    it('already has every topic and year', () => {
      renderTimeline('/timeline?year=1829', first);
      expect(getTexts()).toEqual(['Translation', 'Missouri']);
      expect(button(/All topics/)).toHaveTextContent('6');
      expect(button('1836, 1 event')).toBeEnabled();
      expect(highlighted()).toEqual(['1829, 1 event']);
    });

    it('keeps the reader in the same place when the others arrive', () => {
      const { loadAll } = renderTimeline('/timeline?year=1829', first);
      scrollTo(300);
      loadAll();
      expect(getTexts()).toEqual(allTexts);
      expect(events().scrollTop).toBe(YEAR_HEIGHT + 300);
      expect(highlighted()).toEqual(['1829, 1 event']);
    });

    it('goes to a year that was picked before it was there', async () => {
      const user = renderTimeline('/timeline?year=1829', first);
      await user.click(button('1836, 1 event'));
      expect(highlighted()).toEqual(['1836, 1 event']);
      user.loadAll();
      expect(events().scrollTop).toBe(3 * YEAR_HEIGHT);
      expect(highlighted()).toEqual(['1836, 1 event']);
    });

    it('stays at the event that a link opened', () => {
      const { loadAll } = renderTimeline(
        `/timeline?event=${kirtland?.id ?? ''}`,
        kirtland && [kirtland]
      );
      loadAll();
      expect(getTexts()).toEqual(allTexts);
      expect(highlighted()).toEqual(['1836, 1 event']);
    });
  });

  describe('a link to an event', () => {
    const [, , , , announcement, interview] = allEvents;
    const linked = () =>
      screen
        .getAllByTestId('timeline-event')
        .filter((event) => event.getAttribute('aria-current') === 'true')
        .map((event) => event.querySelector('.font-serif')?.textContent);

    it('opens the timeline at the event, and highlights it', () => {
      renderTimeline(`/timeline?event=${interview?.id ?? ''}`);
      expect(linked()).toEqual(['Interview']);
      expect(highlighted()).toEqual(['1852 to 1883, 2 events']);
      expect(events().scrollTop).toBeGreaterThan(3 * YEAR_HEIGHT);
    });

    it('shows the event when the topic in the URL does not have it', () => {
      renderTimeline(`/timeline?topic=1&event=${announcement?.id ?? ''}`);
      expect(getTexts()).toEqual(allTexts);
      expect(linked()).toEqual(['Announcement']);
    });

    it('is left behind by picking a year or a topic', async () => {
      const user = renderTimeline(`/timeline?event=${plates.id}`);
      await user.click(button('1836, 1 event'));
      expect(window.location.search).toBe('?year=1836');
      expect(linked()).toEqual([]);
      expect(events().scrollTop).toBe(3 * YEAR_HEIGHT);

      await goBack();
      expect(linked()).toEqual(['Joseph obtains the plates']);
      await user.click(button(/Zion/));
      expect(window.location.search).toBe('?year=1827&topic=2');
      expect(linked()).toEqual([]);
    });

    it('is left behind by scrolling, which does not move the reader', async () => {
      renderTimeline(`/timeline?event=${plates.id}`);
      scrollTo(2 * YEAR_HEIGHT + 30);
      await waitFor(() => expect(window.location.search).toBe('?year=1831'));
      expect(events().scrollTop).toBe(2 * YEAR_HEIGHT + 30);
    });

    it('is copied by clicking the date, which a toast confirms', async () => {
      const user = renderTimeline();
      expect(screen.getByRole('status')).toBeEmptyDOMElement();
      await user.click(button('September 22, 1827 (copy link)'));
      expect(await navigator.clipboard.readText()).toBe(
        `http://localhost/timeline?event=${plates.id}`
      );
      expect(screen.getByRole('status')).toHaveTextContent('Copied link');
      await waitFor(
        () => expect(screen.getByRole('status')).toBeEmptyDOMElement(),
        { timeout: 4500 }
      );
    });

    it('says so when it cannot be copied', async () => {
      const user = renderTimeline();
      jest
        .spyOn(navigator.clipboard, 'writeText')
        .mockRejectedValueOnce(new Error('Not allowed'));
      await user.click(button('September 22, 1827 (copy link)'));
      expect(await screen.findByText('Could not copy the link')).toBeVisible();
    });
  });

  it.each([
    '?event=999999',
    '?condensed=true&filteredCategories=[1,2]&selectedIndex=4',
    '?year=1700&topic=99',
    '?year=nonsense',
  ])('opens on 1827 with %s', (search) => {
    renderTimeline(`/timeline${search}`);
    expect(highlighted()).toEqual(['1827, 1 event']);
  });
});
