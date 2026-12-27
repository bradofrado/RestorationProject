/** @jest-environment node */
import fs from 'fs';
import {
  getBlocksChangedSince,
  updateBlockRevisions,
} from '~/utils/essay-document/block-revisions';
import { listBlocks } from '~/utils/essay-document/block-list';
import {
  convertBlocks,
  type OldBlock,
} from '~/utils/essay-document/convert-blocks';
import {
  type BlockChange,
  editBlocks,
} from '~/utils/essay-document/edit-blocks';
import {
  type EssayDocumentBlock,
  essayDocumentSchema,
  type Inline,
} from '~/utils/essay-document/schema';
import {
  formatBlock,
  formatInline,
  type FormattedText,
  joinText,
  parseBlock,
  parseInline,
} from '~/utils/essay-document/text-format';

const text = (text: string, ...styles: ('bold' | 'italic')[]) => ({
  type: 'text' as const,
  text,
  styles: Object.fromEntries(styles.map((x) => [x, true as const])),
});
const link = (href: string, ...content: ReturnType<typeof text>[]) => ({
  type: 'link' as const,
  href,
  content,
});
const footnote = (link: string, note = '') => ({
  type: 'footnote' as const,
  props: { link, note },
});
const url = 'https://a.com';

const roundTrip = (block: EssayDocumentBlock): EssayDocumentBlock => ({
  ...parseBlock(formatBlock(block)),
  id: block.id,
  children: block.children.map(roundTrip),
});

describe('the text format', () => {
  it.each<[string, Inline[], string]>([
    [
      'styles',
      [text('a'), text('b', 'bold'), text('c', 'italic')],
      'a**b***c*',
    ],
    [
      'styles inside others',
      [text('a', 'bold'), text('b', 'bold', 'italic'), text('c', 'bold')],
      '**a*b*c**',
    ],
    ['asterisks and backslashes', [text('5 * 3 \\ 2')], '5 \\* 3 \\\\ 2'],
    ['brackets that are only text', [text('O[liver] [sic]')], 'O[liver] [sic]'],
    ['text that looks like a link', [text(`[a](${url})`)], `\\[a\\](${url})`],
    ['text that looks like a footnote', [text('[^1]')], '\\[^1\\]'],
    ['a lone bracket', [text('a ] b [')], 'a \\] b \\['],
    ['a link', [link(url, text('a'))], `[a](${url})`],
    [
      'a link with styles',
      [link(url, text('a'), text('b', 'bold')), text('c')],
      `[a**b**](${url})c`,
    ],
    ['a bold link', [link(url, text('a', 'bold'))], `**[a](${url})**`],
    [
      'a link with parentheses',
      [link(`${url}/Book_(object)`, text('[a] b'))],
      `[[a] b](${url}/Book_(object))`,
    ],
    [
      'a link with one parenthesis',
      [link(`${url}/a)b`, text('a'))],
      `[a](${url}/a\\)b)`,
    ],
    [
      'a link that looks like a footnote',
      [link(url, text('^1'))],
      `[\\^1](${url})`,
    ],
    ['line breaks', [text('a\nb')], 'a\nb'],
  ])('writes and reads %s', (_, content, expected) => {
    const formatted = formatInline(content);
    expect(formatted).toEqual({ text: expected });
    expect(parseInline(formatted)).toEqual(content);
  });

  it('keeps footnotes in a list, also when two are the same', () => {
    const content = [
      text('a'),
      footnote(url, 'Page 4'),
      footnote(url),
      footnote(url),
    ];
    const formatted = formatInline(content);
    expect(formatted).toEqual({
      text: 'a[^1][^2][^3]',
      footnotes: [{ link: url, note: 'Page 4' }, { link: url }, { link: url }],
    });
    expect(parseInline(formatted)).toEqual(content);
  });

  it.each<[string, FormattedText, string]>([
    ['bold that stays open', { text: 'a **b' }, 'not closed'],
    ['too many asterisks', { text: '****' }, 'Write \\*'],
    ['a missing footnote', { text: 'a[^1]' }, 'There is no footnote 1'],
    [
      'a footnote used twice',
      { text: '[^1][^1]', footnotes: [{ link: url }] },
      'used twice',
    ],
    [
      'a footnote that is not used',
      { text: 'a', footnotes: [{ link: url }] },
      'The text has no [^1]',
    ],
    [
      'a footnote in a link',
      { text: `[a[^1]](${url})`, footnotes: [{ link: url }] },
      'cannot have a footnote',
    ],
  ])('refuses %s', (_, formatted, message) => {
    expect(() => parseInline(formatted)).toThrow(message);
  });

  it('gives back any text that an essay can have', () => {
    // The same numbers every time, so that a failure can be repeated
    let seed = 1;
    const random = (max: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % max;
    };
    const pieces = [
      'a',
      ' ',
      '*',
      '**',
      '[',
      ']',
      '(',
      ')',
      '\\',
      '^1',
      '[^1]',
      '\n',
      '[sic]',
      '](',
      'é',
      '“',
    ];
    const word = () =>
      Array.from(
        { length: random(6) },
        () => pieces[random(pieces.length)]
      ).join('');
    const styled = () =>
      text(word(), ...(['bold', 'italic'] as const).filter(() => random(2)));
    for (let i = 0; i < 20_000; i++) {
      const content = joinText(
        Array.from({ length: random(6) }, (): Inline => {
          const kind = random(4);
          if (kind === 0) return footnote(`${url}/${word()}`, word());
          if (kind === 1) return link(`${url}/${word()}`, styled(), styled());
          return styled();
        })
      );
      expect(parseInline(formatInline(content))).toEqual(content);
    }
  });
});

/** The essays in prisma/seed.sql, converted the way that the real ones were */
const readSampleEssays = () => {
  const sql = fs.readFileSync('prisma/seed.sql', 'utf8');
  const readRows = (table: string) => {
    const start = sql.indexOf(`INSERT INTO "${table}"`);
    const body = sql.slice(
      sql.indexOf('VALUES', start),
      sql.indexOf(';\n', start)
    );
    return Array.from(body.matchAll(/^\s*\((.*)\)[,;]?$/gm), ([, row = '']) =>
      Array.from(row.matchAll(/'((?:[^']|'')*)'|([^,\s]+)/g), (m) =>
        m[1] === undefined
          ? m[2] === 'NULL'
            ? null
            : m[2] ?? null
          : m[1].replaceAll("''", "'")
      )
    );
  };
  const data = new Map(
    readRows('EditableData').map(([, content, properties, id]) => [
      id,
      { content, properties },
    ])
  );
  const essays = new Map<string, OldBlock[]>();
  for (const [id, component, pageId] of readRows('ComponentSettings')) {
    essays.set(pageId ?? '', [
      ...(essays.get(pageId ?? '') ?? []),
      { id: Number(id), component, data: data.get(id) ?? null } as OldBlock,
    ]);
  }
  return Array.from(essays.values(), convertBlocks);
};

describe('blocks', () => {
  const every: unknown[] = [
    { type: 'heading', props: { level: 3 }, content: [text('Title')] },
    { type: 'paragraph', props: {}, content: [] },
    {
      type: 'bulletListItem',
      props: {},
      content: [text('One')],
      children: [
        {
          id: 'inner',
          type: 'numberedListItem',
          props: { start: 3 },
          content: [text('In')],
          children: [],
        },
      ],
    },
    { type: 'numberedListItem', props: {}, content: [text('Two')] },
    {
      type: 'sourceQuote',
      props: {
        reference: 'Moses 1:39',
        links: JSON.stringify([{ link: url, note: 'Page 4' }, { link: url }]),
        isVerse: true,
      },
      content: [text('39 For behold'), footnote(url)],
    },
    { type: 'timeline', props: { categoryId: 7, itemIds: '' } },
    { type: 'timeline', props: { categoryId: 7, itemIds: '[]' } },
    {
      type: 'topicList',
      props: { categoryId: 7, itemIds: '[72,3]', group: true },
    },
    { type: 'essayImage', props: { url: '/a.png', alt: '', height: 300 } },
    {
      type: 'carousel',
      props: { images: JSON.stringify([{ url, alt: 'A' }]), height: 200 },
    },
    { type: 'custom', props: { name: 'BOM Names Heatmap' } },
  ];

  it('survive a round trip, for every type', () => {
    const blocks = essayDocumentSchema.parse(
      every.map((block, i) => ({
        id: `${i}`,
        children: [],
        ...(block as object),
      }))
    );
    expect(new Set(blocks.map(({ type }) => type)).size).toBe(10);
    expect(blocks.map(roundTrip)).toEqual(blocks);
  });

  it('keep every event apart from no events', () => {
    const [all, none] = [every[5], every[6]].map((x) =>
      formatBlock(x as EssayDocumentBlock)
    );
    expect(all).toMatchObject({ eventIds: 'all' });
    expect(none).toMatchObject({ eventIds: [] });
  });

  it('survive a round trip in every sample essay', () => {
    const essays = readSampleEssays();
    expect(essays.length).toBeGreaterThan(2);
    for (const essay of essays) {
      expect(essay.length).toBeGreaterThan(0);
      expect(essay.map(roundTrip)).toEqual(essay);
    }
  });
});

const paragraph = (
  id: string,
  children: EssayDocumentBlock[] = []
): EssayDocumentBlock => ({
  id,
  type: 'paragraph',
  props: {},
  content: [text(id)],
  children,
});
const essay = [
  paragraph('a'),
  paragraph('b', [paragraph('b1'), paragraph('b2')]),
  paragraph('c'),
];
const edit = (...changes: BlockChange[]) => {
  let count = 0;
  return editBlocks(essay, changes, () => `new${++count}`);
};
const outline = (blocks: EssayDocumentBlock[]) =>
  listBlocks(blocks)
    .map(({ block, parentId }) => (parentId ? `${parentId}/` : '') + block.id)
    .join(' ');
const write = (text: string) => ({ type: 'paragraph' as const, text });

describe('editBlocks', () => {
  it.each<[string, BlockChange, string]>([
    [
      'inserts at the start',
      { op: 'insert', after: null, blocks: [write('x'), write('y')] },
      'new1 new2 a b b/b1 b/b2 c',
    ],
    [
      'inserts after an indented block',
      { op: 'insert', after: 'b1', blocks: [write('x')] },
      'a b b/b1 b/new1 b/b2 c',
    ],
    [
      'inserts under a block',
      { op: 'insert', after: null, parentId: 'a', blocks: [write('x')] },
      'a a/new1 b b/b1 b/b2 c',
    ],
    [
      'moves with what is indented',
      { op: 'move', id: 'b', after: 'c' },
      'a c b b/b1 b/b2',
    ],
    ['moves out', { op: 'move', id: 'b2', after: 'a' }, 'a b2 b b/b1 c'],
    ['deletes', { op: 'delete', id: 'a' }, 'b b/b1 b/b2 c'],
    [
      'replaces and keeps what is indented',
      { op: 'replace', id: 'b', block: write('x') },
      'a b b/b1 b/b2 c',
    ],
  ])('%s', (_, change, expected) => {
    const before = JSON.stringify(essay);
    expect(outline(edit(change).blocks)).toBe(expected);
    expect(JSON.stringify(essay)).toBe(before);
  });

  it('runs changes in order', () => {
    const { blocks, insertedIds } = edit(
      { op: 'insert', after: 'a', blocks: [write('x')] },
      { op: 'insert', after: 'a', blocks: [write('y')] },
      { op: 'delete', id: 'c' }
    );
    expect(outline(blocks)).toBe('a new2 new1 b b/b1 b/b2');
    expect(insertedIds).toEqual(['new1', 'new2']);
  });

  it.each<[string, BlockChange, (string | number)[], string]>([
    [
      'a block that is not there',
      { op: 'delete', id: 'x' },
      ['id'],
      'There is no block "x"',
    ],
    [
      'a place that is not there',
      { op: 'insert', after: 'x', blocks: [write('')] },
      ['after'],
      'There is no block "x"',
    ],
    [
      'two places',
      { op: 'move', id: 'c', after: 'b', parentId: 'b' },
      ['parentId'],
      'Only use this',
    ],
    [
      'moving under itself',
      { op: 'move', id: 'b', after: 'b1' },
      ['after'],
      'under itself',
    ],
    [
      'deleting a block with others under it',
      { op: 'delete', id: 'b' },
      ['id'],
      '2 blocks are indented',
    ],
    [
      'wrong text',
      { op: 'insert', after: null, blocks: [write('a'), write('*')] },
      ['blocks', 1, 'text'],
      'not closed',
    ],
  ])('refuses %s, and says where', (_, change, path, message) => {
    try {
      edit({ op: 'delete', id: 'a' }, change);
    } catch (error) {
      expect(error).toMatchObject({ path: ['changes', 1, ...path] });
      expect((error as Error).message).toContain(message);
      return;
    }
    throw new Error('It was not refused');
  });
});

describe('block revisions', () => {
  const next = (
    before: EssayDocumentBlock[],
    after: EssayDocumentBlock[],
    stored: unknown,
    revision: number
  ) => updateBlockRevisions({ before, after, stored, revision });
  const changed = (
    blocks: EssayDocumentBlock[],
    stored: unknown,
    revision: number,
    since: number
  ) =>
    getBlocksChangedSince({ blocks, stored, revision, since }).map(
      ({ block }) => block.id
    );

  it('tell which blocks changed since a revision', () => {
    const first = edit({ op: 'replace', id: 'b1', block: write('x') }).blocks;
    const one = next(essay, first, null, 4);
    expect(changed(first, one, 5, 4)).toEqual(['b1']);

    const second = editBlocks(
      first,
      [{ op: 'replace', id: 'c', block: write('y') }],
      () => ''
    ).blocks;
    const two = next(first, second, one, 5);
    expect(changed(second, two, 6, 5)).toEqual(['c']);
    expect(changed(second, two, 6, 4)).toEqual(['b1', 'c']);
    expect(changed(second, two, 6, 6)).toEqual([]);
    // From before anything was known
    expect(changed(second, two, 6, 3)).toHaveLength(5);
  });

  it('are not used after an older release saved a draft', () => {
    const stored = next(essay, essay, null, 4);
    expect(changed(essay, stored, 7, 5)).toHaveLength(5);
  });
});
