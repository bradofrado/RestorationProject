/** @jest-environment node */
import {
  convertBlocks,
  toInline,
  type OldBlock,
} from '~/utils/essay-document/convert-blocks';
import { getEssay, getFootnotes } from '~/utils/essay';
import { getDocumentCitations } from '~/utils/essay-document/citations';
import {
  essayDocumentSchema,
  essayDraftSchema,
  parseItemIds,
  parseLinks,
} from '~/utils/essay-document/schema';
import { compareEssay } from '../../scripts/compare-essays';
import { createCategory, createItem, createPage } from './fixtures';

const footnote = (link: string, note = '') => ({
  type: 'footnote',
  props: { link, note },
});
const text = (text: string, bold?: true) => ({
  type: 'text',
  text,
  styles: bold ? { bold } : {},
});

const categories = [
  createCategory({
    id: 7,
    items: [
      createItem({ id: 71, text: 'One', links: [{ link: 'https://a.com/1' }] }),
      createItem({ id: 72, text: 'Two', links: [{ link: 'https://a.com/2' }] }),
    ],
  }),
];

const convert = (...blocks: Parameters<typeof createPage>[0]) =>
  convertBlocks(createPage(blocks).settings);

describe('toInline', () => {
  it('reads citations in every stored form', () => {
    expect(
      toInline(
        'A[{"link":"https://a.com/?x=1&amp;section=2","note":"Page &amp; line"}]' +
          'B[https://a.com/b]' +
          'C[{&quot;link&quot;:&quot;https://a.com/?x=1&section=2&quot;}]'
      )
    ).toEqual([
      text('A'),
      footnote('https://a.com/?x=1&section=2', 'Page & line'),
      text('B'),
      footnote('https://a.com/b'),
      text('C'),
      footnote('https://a.com/?x=1&section=2'),
    ]);
  });

  it('keeps other brackets as text', () => {
    expect(toInline("O[liver] Cowdery [Joseph's] [1]")).toEqual([
      text("O[liver] Cowdery [Joseph's] [1]"),
    ]);
  });

  it('shows old line breaks as spaces, as browsers do', () => {
    expect(toInline('One\r\ntwo\nthree')).toEqual([text('One two three')]);
  });

  it('decodes text and keeps bold words', () => {
    expect(toInline('This &amp; <b>that</b> too')).toEqual([
      text('This & '),
      text('that', true),
      text(' too'),
    ]);
  });
});

describe('convertBlocks', () => {
  it('keeps every event apart from no events', () => {
    const blocks = convert(
      ['Timeline', '7', {}],
      ['Timeline', '7', { timelineItemIds: [] }],
      ['Timeline', '7', { timelineItemIds: [72] }]
    );
    expect(
      blocks.map((x) => x.type === 'timeline' && parseItemIds(x.props.itemIds))
    ).toEqual([undefined, [], [72]]);
  });

  it('turns a typed list into one block for each item', () => {
    expect(
      convert(['List', 'custom', { items: ['One', 'Two[https://a.com/2]'] }])
    ).toMatchObject([
      { id: 'old-1-0', type: 'bulletListItem', content: [text('One')] },
      {
        id: 'old-1-1',
        content: [text('Two'), footnote('https://a.com/2')],
      },
    ]);
  });

  it('keeps headers and plain quotes as readers see them', () => {
    expect(
      convert(
        ['Header', 'Faith &amp; [works]', { level: 1 }],
        ['Quote', 'A &amp; [https://a.com/b]', { links: ['https://a.com/c'] }]
      )
    ).toMatchObject([
      { type: 'heading', content: [text('Faith & [works]')] },
      {
        type: 'sourceQuote',
        content: [text('A &amp; [https://a.com/b]')],
        props: { links: '[{"link":"https://a.com/c"}]' },
      },
    ]);
  });

  it('stops on a block that it does not know or cannot read', () => {
    const unknown = { id: 5, component: 'Video', data: null };
    expect(() => convertBlocks([unknown as unknown as OldBlock])).toThrow(
      'Block 5 (Video): Unknown block type Video'
    );
    expect(() => convert(['Header', 'Text', { level: 9 }])).toThrow('Block 1');
  });
});

describe('essayDocumentSchema', () => {
  const quote = (links: string) => ({
    id: 'a',
    type: 'sourceQuote',
    props: { reference: '', links, isVerse: false },
    content: [],
    children: [],
  });

  it('checks lists stored as JSON, but leaves them as strings', () => {
    const [block] = essayDocumentSchema.parse([quote('[{"link":"x"}]')]);
    expect(block).toEqual(quote('[{"link":"x"}]'));
    expect(parseLinks('[{"link":"x"}]')).toEqual([{ link: 'x' }]);
    expect(essayDocumentSchema.safeParse([quote('{')]).success).toBe(false);
  });

  it('refuses types that essays do not have', () => {
    expect(
      essayDocumentSchema.safeParse([{ ...quote('[]'), type: 'table' }]).success
    ).toBe(false);
  });
});

describe('compareEssay', () => {
  const page = createPage([
    ['Header', 'Essay title', { level: 1 }],
    ['Header', 'Faith &amp; works', { level: 2 }],
    ['Paragraph', 'One &amp; <b>two</b>[https://a.com/b] [sic]'],
    ['List', 'custom', { group: false, items: ['Item[https://a.com/c]'] }],
    ['List', 'custom', { group: false, items: [] }],
    [
      'Quote',
      '1 First[https://a.com/d] 2 Second [3]',
      {
        quote: '',
        reference: 'Moses 1',
        links: ['https://a.com/e'],
        isVerse: true,
      },
    ],
    ['Quote', 'Plain &amp; [good]', { quote: '', reference: null, links: [] }],
    ['Timeline', '7', { dotColor: '#ad643a', timelineItemIds: [72] }],
    ['List', '7', { group: true, items: [] }],
    ['Image', '/image.png'],
    [
      'Carousel',
      'custom',
      { height: 300, images: [{ url: '/a.png', alt: 'A' }] },
    ],
    ['Footnotes', '', { title: 'Footnotes', headerLevel: 2 }],
  ]);
  const document = convertBlocks(page.settings);

  it('allows repaired links, but still finds a difference after one', () => {
    const page = createPage([
      ['Paragraph', 'A[https://a.com/?x=1&amp;amp;amp;seq=5]'],
      ['Paragraph', 'B[https://a.com/b]'],
    ]);
    const [first, second] = convertBlocks(page.settings);
    expect(first).toMatchObject({
      content: [text('A'), footnote('https://a.com/?x=1&seq=5')],
    });
    expect(compareEssay(page, [first!, second!], [])).toEqual([]);

    const [other] = convert(['Paragraph', 'B[https://a.com/c]']);
    expect(compareEssay(page, [first!, other!], []).join()).toContain(
      'footnotes, line 2'
    );
  });

  it('finds no differences after converting', () => {
    expect(compareEssay(page, document, categories)).toEqual([]);
  });

  it.each([
    ['a missing block', () => document.slice(0, -1), 'text'],
    [
      'a lost footnote',
      () =>
        document.map((block) =>
          block.type === 'paragraph'
            ? { ...block, content: block.content.slice(0, 2) }
            : block
        ),
      'footnotes',
    ],
    [
      'every event instead of the chosen ones',
      () =>
        document.map((block) =>
          block.type === 'timeline'
            ? { ...block, props: { ...block.props, itemIds: '' } }
            : block
        ),
      'events',
    ],
  ])('reports %s', (_, change, part) => {
    expect(compareEssay(page, change(), categories).join('\n')).toContain(
      `${part}, line`
    );
  });
});

describe('getDocumentCitations', () => {
  it('finds the same citations as the published page, in the same order', () => {
    const page = createPage([
      ['Paragraph', 'One[https://a.com/a] two[https://a.com/b]'],
      ['Timeline', '7', { dotColor: '#ad643a', timelineItemIds: [72] }],
      [
        'Quote',
        '1 Verse[https://a.com/c]',
        { quote: '', reference: '', links: ['https://a.com/d'], isVerse: true },
      ],
      ['List', 'custom', { group: false, items: ['Item[https://a.com/a]'] }],
      ['List', '7', { group: true, items: [] }],
    ]);
    const citations = getDocumentCitations(
      convertBlocks(page.settings),
      categories
    );
    expect(citations.map(({ link }) => link.slice(-1))).toEqual([
      'a',
      'b',
      '2',
      'c',
      'd',
      'a',
      '1',
      '2',
    ]);
    expect(getFootnotes(citations)).toEqual(
      getEssay(page, categories).footnotes
    );
  });

  it('counts blocks that are indented under another one', () => {
    const [item] = convert(['Paragraph', 'In[https://a.com/a]']);
    const [parent] = convert(['Paragraph', 'Out[https://a.com/b]']);
    expect(
      getDocumentCitations([{ ...parent!, children: [item!] }], [])
    ).toMatchObject([{ link: 'https://a.com/b' }, { link: 'https://a.com/a' }]);
  });
});

describe('essayDraftSchema', () => {
  const paragraph = (item: unknown) => [
    {
      id: 'a',
      type: 'paragraph',
      props: { textColor: 'red', textAlignment: 'left' },
      content: [item],
      children: [],
    },
  ];

  it('leaves out colors and styles that essays do not use', () => {
    const [block] = essayDraftSchema.parse(
      paragraph({ ...text('Hi', true), styles: { bold: true, code: true } })
    );
    expect(block).toEqual({
      id: 'a',
      type: 'paragraph',
      props: {},
      content: [text('Hi', true)],
      children: [],
    });
  });

  it.each([
    footnote('javascript:alert(1)'),
    footnote(''),
    { type: 'link', href: 'mailto:a@example.com', content: [] },
  ])('refuses the link in %j', (item) => {
    const nested = [{ ...paragraph(text('Hi'))[0], children: paragraph(item) }];
    expect(
      essayDraftSchema.safeParse(nested).error?.issues[0]?.message
    ).toMatch('must start with https://');
  });

  it('refuses an essay that is too long', () => {
    const { error } = essayDraftSchema.safeParse(
      paragraph(text('a'.repeat(1_000_001)))
    );
    expect(error?.issues[0]?.message).toBe('The essay is too long to save');
  });
});
