/** @jest-environment node */
import {
  extractFootnotes,
  insertFootnotes,
} from '~/utils/essay-document/markdown-footnotes';

const read = (definition: string) =>
  extractFootnotes(`Text[^1]\n\n[^1]: ${definition}`)?.footnotes[0];

describe('extractFootnotes', () => {
  it.each([
    ['https://a.com/x My note', 'https://a.com/x', 'My note'],
    ['https://a.com/x.', 'https://a.com/x', ''],
    ['https://a.com/x - page 2', 'https://a.com/x', 'page 2'],
    [
      'Joseph Smith, *History*, https://a.com/x',
      'https://a.com/x',
      'Joseph Smith, History',
    ],
    [
      '[History, 1838](https://a.com/x "T"), page 2.',
      'https://a.com/x',
      'History, 1838, page 2.',
    ],
    ['<https://a.com/x> note', 'https://a.com/x', 'note'],
    ['See (https://a.com/x).', 'https://a.com/x', 'See.'],
    ['https://a.com/Book_(object)', 'https://a.com/Book_(object)', ''],
    ['https://a.com/x\n    second line', 'https://a.com/x', 'second line'],
  ])('reads %j', (definition, link, note) => {
    expect(read(definition)).toEqual({ link, note });
  });

  it('leaves footnotes without a matching web link as text', () => {
    expect(extractFootnotes('A[^1]\n\n[^1]: Only a note')).toBeNull();
    expect(extractFootnotes('A[^1] and [^2]')).toBeNull();
    expect(extractFootnotes('A[^1]\n\n[^1]: javascript:alert(1)')).toBeNull();

    const pasted = extractFootnotes(
      'A[^1] b[^2] c[^3]\n\n[^1]: https://a.com/1\n[^2]: No link\n[^4]: https://a.com/4'
    );
    expect(pasted?.footnotes).toHaveLength(1);
    expect(pasted?.markdown).toContain('b[^2] c[^3]');
    expect(pasted?.markdown).toContain('[^2]: No link');
    expect(pasted?.markdown).toContain('[^4]: https://a.com/4');
    expect(pasted?.markdown).not.toContain('https://a.com/1');
  });
});

describe('insertFootnotes', () => {
  it('replaces the markers and keeps the text around them', () => {
    const { markdown, footnotes } = extractFootnotes(
      'One[^a][^b] two[^a]\n\n[^a]: https://a.com/a A\n[^b]: https://a.com/b\n'
    )!;
    const text = (text: string) => ({ type: 'text', text, styles: {} });
    const footnote = (link: string, note: string) => ({
      type: 'footnote',
      props: { link, note },
    });
    const line = text(markdown.trim());
    const link = { type: 'link', href: 'https://b.com', content: [line] };
    const expected = [
      text('One'),
      footnote('https://a.com/a', 'A'),
      footnote('https://a.com/b', ''),
      text(' two'),
      footnote('https://a.com/a', 'A'),
    ];

    expect(
      insertFootnotes(
        [{ content: [line], children: [{ content: [link], children: [] }] }],
        footnotes
      )
    ).toEqual([
      {
        content: expected,
        children: [
          {
            content: [
              { ...link, content: [text('One'), text(' two')] },
              ...expected.filter(({ type }) => type === 'footnote'),
            ],
            children: [],
          },
        ],
      },
    ]);
  });
});
