import { RenderDocument } from '~/utils/components/event-page/render-document';
import { getDocumentEssay, splitVerses } from '~/utils/essay-document/essay';
import {
  type EssayDocumentBlock,
  type Inline,
} from '~/utils/essay-document/schema';
import { render, screen } from './util';

const text = (text: string, styles = {}) => ({
  type: 'text' as const,
  text,
  styles,
});
const cite = (name: string, note = ''): Inline => ({
  type: 'footnote',
  props: { link: `https://a.com/${name}`, note },
});

const block = (
  type: EssayDocumentBlock['type'],
  content: Inline[],
  props: object = {},
  children: EssayDocumentBlock[] = []
) => ({ id: 'a', type, content, props, children } as EssayDocumentBlock);
const paragraph = (...content: Inline[]) => block('paragraph', content);
const heading = (label: string, level = 2) =>
  block('heading', [text(label)], { level });
const quote = (content: Inline[], isVerse = false) =>
  block('sourceQuote', content, { reference: 'Moses 1', links: '[]', isVerse });

const page = { title: 'Essay title', description: 'About it' };
const getEssay = (...blocks: EssayDocumentBlock[]) =>
  getDocumentEssay(page, blocks, []);
const renderEssay = (...blocks: EssayDocumentBlock[]) => {
  render(<RenderDocument page={page} blocks={blocks} categories={[]} />);
  return screen.getByRole('article');
};

describe('getDocumentEssay', () => {
  it('leaves out an opening that repeats the title and description', () => {
    const { nodes } = getEssay(
      heading('Essay title'),
      paragraph(text('About it')),
      paragraph(text('Body'))
    );
    expect(nodes).toEqual([{ type: 'paragraph', content: [text('Body')] }]);
  });

  it('keeps a description that has a citation', () => {
    const { nodes, footnotes } = getEssay(
      heading('Any title', 1),
      paragraph(text('About it'), cite('a'))
    );
    expect(nodes).toHaveLength(1);
    expect(footnotes).toHaveLength(1);
  });

  it('leaves out empty paragraphs at the end only', () => {
    const { nodes } = getEssay(
      paragraph(text('One')),
      paragraph(),
      paragraph(text('Two')),
      paragraph(text(' ')),
      paragraph()
    );
    expect(nodes).toHaveLength(3);
  });

  it('lists level 1 and 2 headers with unique ids, then footnotes', () => {
    const { contents } = getEssay(
      heading('Theories'),
      heading('Theories', 1),
      heading('Details', 3),
      heading('Footnotes'),
      paragraph(text('Text'), cite('a'))
    );
    expect(contents.map(({ id }) => id)).toEqual([
      'theories',
      'theories-2',
      'footnotes-2',
      'footnotes',
    ]);
  });
});

describe('splitVerses', () => {
  it('starts a verse at each number, and keeps footnotes with their verse', () => {
    expect(
      splitVerses([text('1 First [2 b]'), cite('a'), text(' end 2 Second')])
    ).toEqual([
      [text('1 First [2 b]'), cite('a'), text(' end ')],
      [text('2 Second')],
    ]);
  });
});

describe('<RenderDocument/>', () => {
  it('groups list items, and puts indented ones inside their item', () => {
    const article = renderEssay(
      block('bulletListItem', [text('One')]),
      block('bulletListItem', [text('Two')], {}, [
        block('numberedListItem', [text('Inner')]),
      ]),
      block('numberedListItem', [text('Third')], { start: 3 })
    );
    expect(article.querySelectorAll('ul')).toHaveLength(1);
    expect(
      article.querySelector('ul > li:nth-child(2) > ol')
    ).toHaveTextContent('Inner');
    expect(article.querySelector('ol[start="3"]')).toHaveTextContent('Third');
  });

  it('shares one superscript between footnotes that are side by side', () => {
    const article = renderEssay(
      paragraph(
        text('A'),
        cite('a'),
        text(' '),
        cite('b'),
        text(' '),
        text('B', { bold: true })
      ),
      paragraph(text('C'), cite('b'))
    );
    expect(
      Array.from(article.querySelectorAll('sup'), (x) => x.textContent)
    ).toEqual(['1, 2', '2']);
    expect(article.querySelector('p')).toHaveTextContent('A1, 2 B');
  });

  it('shows styles, line breaks and links, but never HTML or bad links', () => {
    const article = renderEssay(
      paragraph(
        text('a\nb', { bold: true, italic: true }),
        { type: 'link', href: 'https://a.com/', content: [text('good')] },
        { type: 'link', href: 'javascript:alert(1)', content: [text('bad')] },
        text('<img src=x>')
      )
    );
    expect(article.querySelector('b i br')).toBeInTheDocument();
    expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual(
      ['good']
    );
    expect(article.querySelector('img')).toBeNull();
    expect(article).toHaveTextContent('bad<img src=x>');
  });

  it('puts quotes that follow each other in one row', () => {
    const article = renderEssay(
      quote([text('One')]),
      quote([text('1 Two 2 Three')], true),
      paragraph(text('Text')),
      quote([text('Alone')])
    );
    const cards = article.querySelectorAll('figure');
    expect(cards).toHaveLength(3);
    expect(cards[0]!.parentElement!.parentElement).toBe(
      cards[1]!.parentElement!.parentElement
    );
    expect(cards[1]!.querySelectorAll('blockquote > span')).toHaveLength(2);
  });
});
