import userEvent from '@testing-library/user-event';
import { SourcesView } from '~/utils/components/sources/sources-view';
import { getEvents } from '~/utils/get-events';
import { groupSources } from '~/utils/sources';
import { createCategory, createItem } from './fixtures';
import { render, screen } from './util';

const letters = Array.from({ length: 14 }, (_, i) =>
  createItem({
    id: 100 + i,
    text: `Event ${i}`,
    links: [{ link: `https://example.com/${i}`, note: `Letter ${i}` }],
  })
);
const cited = createItem({
  id: 200,
  text: 'Cited twice',
  links: [
    { link: 'https://archive.org/1', note: 'Diary' },
    { link: 'https://archive.org/2', note: 'Diary' },
  ],
});
const alsoCited = createItem({
  id: 201,
  text: 'Cited once',
  links: [{ link: 'https://archive.org/1', note: 'Diary' }],
});

const renderSources = () => {
  const events = getEvents([
    createCategory({ items: [...letters, cited, alsoCited] }),
  ]);
  render(
    <SourcesView
      {...groupSources(events)}
      events={Object.fromEntries(events.map((event) => [event.id, event]))}
    />
  );
  return userEvent.setup();
};

const getRows = () => screen.queryAllByTestId('source-row');
const button = (name: RegExp) => screen.getByRole('button', { name });

describe('<SourcesView/>', () => {
  it('shows twelve rows, the most cited first, then all', async () => {
    const user = renderSources();
    expect(getRows()).toHaveLength(12);
    expect(getRows()[0]).toHaveTextContent('DiaryInternet Archive2 events');
    await user.click(button(/^Show all 15$/));
    expect(getRows()).toHaveLength(15);
  });

  it('opens one row at a time, with a link to every page', async () => {
    const user = renderSources();
    await user.click(button(/^Diary/));
    expect(button(/^Diary/)).toHaveAttribute('aria-expanded', 'true');
    expect(
      screen.getAllByRole('link').map((link) => link.getAttribute('href'))
    ).toEqual([
      'https://archive.org/1',
      'https://archive.org/2',
      'https://archive.org/1',
    ]);

    await user.click(button(/^Letter 0/));
    expect(button(/^Diary/)).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('filters by archive and search', async () => {
    const user = renderSources();
    await user.click(button(/^Internet Archive/));
    expect(screen.getByText('1 document, most cited first')).toBeVisible();

    await user.click(button(/^All sources/));
    await user.type(screen.getByLabelText('Search sources'), 'LETTER 1');
    expect(getRows()).toHaveLength(5);

    await user.type(screen.getByLabelText('Search sources'), 'zzz');
    expect(
      screen.getByText(
        'No sources match. Try a shorter word or another archive.'
      )
    ).toHaveAttribute('aria-live', 'polite');
  });
});
