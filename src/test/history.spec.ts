import { compareLines } from '~/utils/compare-lines';
import { compareText, type TextPart } from '~/utils/compare-text';
import { describeDocument } from '~/utils/essay-document/describe-document';
import { type EssayDocumentBlock } from '~/utils/essay-document/schema';

describe('compareLines', () => {
  it.each([
    ['nothing', ['a', 'b'], ['a', 'b'], []],
    ['a changed line', ['a', 'b', 'c'], ['a', 'x', 'c'], [['b', 'x']]],
    ['an added line', ['a', 'c'], ['a', 'b', 'c'], [[null, 'b']]],
    ['a removed line', ['a', 'b', 'c'], ['a', 'c'], [['b', null]]],
    ['a repeated line', ['a'], ['a', 'a'], [[null, 'a']]],
    [
      'changes far apart',
      ['a', 'b', 'c', 'd', 'e'],
      ['x', 'b', 'c', 'd', 'y', 'z'],
      [
        ['a', 'x'],
        ['e', 'y'],
        [null, 'z'],
      ],
    ],
    [
      'a moved line',
      ['a', 'b', 'c'],
      ['b', 'c', 'a'],
      [
        ['a', null],
        [null, 'a'],
      ],
    ],
  ])('finds %s', (_, before, after, expected) => {
    expect(compareLines(before, after).map((x) => [x.before, x.after])).toEqual(
      expected
    );
  });

  it('gives up on finding the smallest difference in huge texts', () => {
    const lines = (name: string) =>
      Array.from({ length: 3000 }, (_, i) => `${name} ${i}`);
    expect(compareLines(lines('a'), lines('b'))).toHaveLength(3000);
  });
});

describe('compareText', () => {
  const show = (parts: TextPart[]) =>
    parts.map((x) => (x.isChanged ? `[${x.text}]` : x.text)).join('');

  it.each([
    ['nothing', 'Same', 'Same', 'Same', 'Same'],
    [
      'a changed letter',
      '1830-04-06',
      '1830-04-07',
      '1830-04-0[6]',
      '1830-04-0[7]',
    ],
    [
      'an added letter',
      'He recieves it',
      'He receives it',
      'He rec[i]eves it',
      'He rece[i]ves it',
    ],
    [
      'an added word',
      'the plates',
      'the gold plates',
      'the plates',
      'the [gold ]plates',
    ],
    [
      'a removed end',
      'He left. Then',
      'He left.',
      'He left.[ Then]',
      'He left.',
    ],
    [
      'another word',
      'Emma went home',
      'Emma stayed home',
      'Emma [went] home',
      'Emma [stayed] home',
    ],
    [
      'another text',
      'Old words here',
      'Something new',
      '[Old words here]',
      '[Something new]',
    ],
    ['a new text', '', 'New', '', '[New]'],
    ['an accent', 'cafe\u0301s', 'cafes', 'caf[e\u0301]s', 'caf[e]s'],
  ])('marks %s', (_, before, after, shownBefore, shownAfter) => {
    const parts = compareText(before, after);
    expect(show(parts.before)).toBe(shownBefore);
    expect(show(parts.after)).toBe(shownAfter);
  });
});

it('describes everything about a block that can change', () => {
  const text = (text: string, styles = {}) =>
    ({ type: 'text', text, styles } as const);
  const blocks: EssayDocumentBlock[] = [
    {
      id: '1',
      type: 'heading',
      props: { level: 2 },
      content: [text('Title')],
      children: [],
    },
    {
      id: '2',
      type: 'bulletListItem',
      props: {},
      content: [
        text('Bold', { bold: true }),
        text(' and '),
        text('both', { bold: true, italic: true }),
        { type: 'link', href: 'https://a.example', content: [text('a link')] },
        {
          type: 'footnote',
          props: { link: 'https://b.example', note: 'Page 1' },
        },
      ],
      children: [
        {
          id: '3',
          type: 'paragraph',
          props: {},
          content: [text('Under it')],
          children: [],
        },
      ],
    },
    {
      id: '4',
      type: 'sourceQuote',
      props: {
        reference: 'Emma',
        links: '[{"link":"https://c.example"}]',
        isVerse: false,
      },
      content: [text('Words')],
      children: [],
    },
    ...(['', '[]', '[4,5]'] as const).map((itemIds, i) => ({
      id: `t${i}`,
      type: 'timeline' as const,
      props: { categoryId: 7, itemIds },
      children: [],
    })),
  ];
  expect(describeDocument(blocks, new Map([[7, 'Plates']]))).toEqual([
    '## Title',
    '• **Bold** and ***both***[a link](https://a.example)[Footnote: Page 1, https://b.example]',
    '    Under it',
    'Quote: Words\nFrom: Emma\nSource: https://c.example',
    'Timeline: Plates, all events',
    'Timeline: Plates, events none',
    'Timeline: Plates, events 4, 5',
  ]);
});
