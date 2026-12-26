import userEvent from '@testing-library/user-event';
import { QueryStateProvider } from '~/utils/components/hooks/query-state';
import { TimelineView } from '~/utils/components/Timeline/timeline-view';
import { getEvents, getTopics } from '~/utils/get-events';
import { createCategory, createItem, utah } from './fixtures';
import { setUrl } from './navigation-mock';
import { render, screen, within } from './util';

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

describe('<TimelineView/>', () => {
  it('starts on 1827 with every topic', () => {
    renderTimeline();
    expect(getTexts()).toEqual(['Joseph obtains the plates']);
    expect(button('1827, 1 event')).toHaveAttribute('aria-pressed', 'true');
    expect(button(/All topics/)).toHaveTextContent('6');
  });

  it('shows the date, topics and every source', () => {
    renderTimeline();
    const event = within(screen.getByTestId('timeline-event'));
    expect(event.getByText('September 22, 1827')).toBeInTheDocument();
    expect(event.getByText('Book of Mormon, Zion')).toBeInTheDocument();
    expect(
      event.getAllByRole('link').map((link) => link.getAttribute('href'))
    ).toEqual(['https://example.com/a', 'https://example.com/b']);
  });

  it('puts the years after 1845 in one bar', async () => {
    const user = renderTimeline();
    await user.click(button('1852 to 1883, 2 events'));
    expect(getTexts()).toEqual(['Announcement', 'Interview']);
    expect(window.location.search).toBe('?year=later');
    expect(button('Later')).toBeDisabled();
  });

  it('skips empty years for the chosen topic', async () => {
    const user = renderTimeline('/timeline?year=1827&topic=2');
    expect(button('Earlier')).toBeDisabled();
    await user.click(button('Later'));
    expect(getTexts()).toEqual(['Missouri']);
    await user.click(button('Later'));
    expect(getTexts()).toEqual(['Announcement', 'Interview']);
  });

  it('keeps the year when the topic changes', async () => {
    const user = renderTimeline();
    await user.click(button(/Temple/));
    expect(window.location.search).toBe('?year=1827&topic=3');
    expect(screen.getByText(/Nothing recorded for this topic/)).toBeVisible();
    await user.click(button(/All topics/));
    expect(getTexts()).toEqual(['Joseph obtains the plates']);
  });

  it('opens the first year of a topic when the URL has no year', () => {
    renderTimeline('/timeline?topic=3');
    expect(getTexts()).toEqual(['Kirtland']);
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
    expect(getTexts()).toEqual(['Joseph obtains the plates']);
  });
});
