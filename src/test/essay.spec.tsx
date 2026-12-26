import userEvent from '@testing-library/user-event';
import { splitQuote } from '~/utils/components/event-page/display-list';
import { RenderPage } from '~/utils/components/event-page/render-page';
import { getEssay } from '~/utils/essay';
import { type EventPage } from '~/utils/types/page';
import { createCategory, createItem, createPage, utah } from './fixtures';
import { render, screen, within } from './util';

const cite = (link: string, note?: string) =>
  `[${JSON.stringify({ link, note })}]`;
const A = 'https://example.com/a';
const B = 'https://example.com/b';
const C = 'https://example.com/c?volume=2';

const categories = [
  createCategory({
    id: 7,
    items: [
      createItem({
        date: utah(1822),
        type: 'ESTIMATE_YEAR',
        text: 'A seer stone',
        links: [{ link: B }],
      }),
      createItem({
        date: utah(1825, 10, 18),
        text: 'Hired',
        links: [{ link: A }, { link: C }],
      }),
    ],
  }),
  createCategory({
    id: 8,
    items: [
      createItem({
        subcategory: 'Stone',
        text: '"His face in his hat - and more" - Emma Smith',
        date: utah(1879, 10, 1),
        links: [{ link: C }],
      }),
    ],
  }),
];

const renderEssay = (page: EventPage) => {
  render(<RenderPage page={page} categories={categories} />);
  return userEvent.setup();
};
const getNumbers = () =>
  screen
    .getAllByRole('link', { name: /^Footnote \d+$/ })
    .map((link) => link.textContent);

describe('getEssay', () => {
  it('leaves out blocks that repeat the title and description', () => {
    const { blocks } = getEssay(
      createPage(
        [
          ['Header', 'The title again', { level: 1 }],
          ['Paragraph', 'About the &amp; essay'],
          ['Paragraph', 'Body'],
        ],
        { description: 'About the & essay' }
      ),
      []
    );
    expect(blocks.map(({ data }) => data.content)).toEqual(['Body']);
  });

  it('keeps an introduction that differs from the description', () => {
    const { blocks } = getEssay(
      createPage([
        ['Header', 'The title again', { level: 1 }],
        ['Paragraph', `About the essay${cite(A)}`],
      ]),
      []
    );
    expect(blocks.map((block) => block.component)).toEqual([
      'Paragraph',
      'Footnotes',
    ]);
  });

  it('lists level 1 and 2 headers with unique ids', () => {
    const { contents } = getEssay(
      createPage([
        ['Header', 'Title', { level: 1 }],
        ['Header', 'Theories', { level: 1 }],
        ['Header', 'Theories', { level: 2 }],
        ['Header', 'Details', { level: 3 }],
        ['Header', 'Footnotes', { level: 2 }],
        ['Paragraph', `Text${cite(A)}`],
      ]),
      []
    );
    expect(contents.map(({ id }) => id)).toEqual([
      'theories',
      'theories-2',
      'footnotes-2',
      'footnotes',
    ]);
  });

  it('survives settings that do not parse', () => {
    const page = createPage([['Paragraph', 'Text [1] [sic]']]);
    page.settings[0]!.data.properties = '{';
    expect(getEssay(page, []).footnotes).toEqual([]);
  });
});

describe('splitQuote', () => {
  it('only splits off a name after the quotation', () => {
    expect(splitQuote('"A stone - in a hat" -Emma Smith')).toEqual({
      quote: '"A stone - in a hat"',
      name: 'Emma Smith',
    });
    expect(splitQuote('A father-in-law')).toEqual({
      quote: 'A father-in-law',
      name: undefined,
    });
  });
});

describe('<RenderPage/>', () => {
  const page = createPage([
    ['Header', 'Title again', { level: 1 }],
    ['Header', 'First', { level: 1 }],
    ['Paragraph', `One${cite(A)}${cite(B, 'Page 2')} and <b>two</b>${cite(A)}`],
    ['Timeline', '7', { dotColor: '#ad643a' }],
    [
      'Quote',
      `1 First${cite(C)} 2 Second`,
      { quote: '', reference: 'Abraham 1', links: [], isVerse: true },
    ],
    ['List', '8', { group: true, items: [] }],
  ]);

  it('numbers citations in reading order and reuses numbers', () => {
    renderEssay(page);
    expect(getNumbers()).toEqual(['1', '2', '1', '3', '1', '4', '4', '4']);
    expect(document.body).not.toHaveTextContent('{"link"');
  });

  it('shows one footnotes section with every source', () => {
    renderEssay(page);
    const section = screen.getByRole('region', { name: 'Footnotes' });
    expect(
      within(section)
        .getAllByRole('link', { name: /^(?!Back)/ })
        .map((link) => link.getAttribute('href'))
    ).toEqual([A, B, B, C]);
    expect(section).toHaveTextContent('Page 2, example.com');
  });

  it('uses the footnotes block where there is one', () => {
    renderEssay(
      createPage([
        ['Paragraph', `One${cite(A)}`],
        ['Footnotes', '', { title: 'Footnotes', headerLevel: 2 }],
        ['Paragraph', 'After'],
      ])
    );
    const section = screen.getAllByRole('region', { name: 'Footnotes' });
    expect(section).toHaveLength(1);
    expect(section[0]!.compareDocumentPosition(screen.getByText('After'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );
  });

  it('leaves out footnotes and contents when there is nothing to list', () => {
    renderEssay(createPage([['Paragraph', 'Only [good] text']]));
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.getByText('Only [good] text')).toBeInTheDocument();
  });

  it('moves focus to the note and back to the citation that was followed', async () => {
    const user = renderEssay(page);
    const citation = screen.getAllByRole('link', { name: 'Footnote 1' })[1]!;
    Element.prototype.scrollIntoView = jest.fn();
    await user.click(citation);
    expect(document.activeElement).toHaveAttribute('id', 'note-1');
    await user.click(
      screen.getByRole('link', { name: 'Back to the text for footnote 1' })
    );
    expect(document.activeElement).toBe(citation);
  });

  it('marks exact dates and estimates on the timeline', () => {
    renderEssay(page);
    expect(screen.getByText('About 1822')).toBeInTheDocument();
    expect(screen.getByText('October 18, 1825')).toBeInTheDocument();
    expect(screen.getAllByTestId('exact-dot')).toHaveLength(1);
    expect(screen.getAllByTestId('estimate-dot')).toHaveLength(1);
  });

  it('shows who said a quote under it', () => {
    renderEssay(page);
    expect(screen.getByRole('heading', { name: 'Stone' })).toBeInTheDocument();
    expect(screen.getByText('Emma Smith, October 1, 1879')).toBeInTheDocument();
  });

  it('has one level 1 header and ignores saved colors', () => {
    renderEssay(page);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'First' })).toHaveStyle({
      color: '',
    });
    expect(document.querySelector('article [style*="color"]')).toBeNull();
  });
});
