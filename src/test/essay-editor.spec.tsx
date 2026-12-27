import { act, configure, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import EssayEditor, {
  type ReplaceDocument,
} from '~/utils/components/essay-editor/essay-editor';
import { type EssayDocumentBlock } from '~/utils/essay-document/schema';
import { categories } from './util';

jest.mock('src/utils/api', () => ({
  api: {
    timeline: { getCategories: { useQuery: () => ({ data: categories }) } },
  },
}));

// jsdom has no layout, and the editor asks where things are
class Rect implements DOMRect {
  constructor(
    public x = 0,
    public y = 0,
    public width = 0,
    public height = 0
  ) {}
  left = this.x;
  top = this.y;
  right = this.x + this.width;
  bottom = this.y + this.height;
  toJSON = () => ({});
  static fromRect = () => new Rect();
}

// CI can stall for longer than the usual limit of one second
configure({ asyncUtilTimeout: 10000 });

beforeAll(() => {
  global.DOMRect = Rect;
  const getRect = () => new Rect();
  Element.prototype.getBoundingClientRect = getRect;
  Range.prototype.getBoundingClientRect = getRect;
  Range.prototype.getClientRects = () => [new Rect()] as unknown as DOMRectList;
  document.elementFromPoint = () => null;
  document.elementsFromPoint = () => [];
  // It warns about the missing viewport tag, which only matters on phones
  jest.spyOn(console, 'warn').mockImplementation();
});
afterAll(() => jest.restoreAllMocks());

const renderEditor = (initialDocument: EssayDocumentBlock[] = []) => {
  let read = () => initialDocument;
  let replace: ReplaceDocument | undefined;
  const onChange = jest.fn();
  render(
    <EssayEditor
      initialDocument={initialDocument}
      categories={categories}
      onChange={(getDocument) => {
        read = getDocument;
        onChange();
      }}
      onReady={(replaceDocument) => (replace = replaceDocument)}
    />
  );
  return {
    user: userEvent.setup(),
    onChange,
    replaceDocument: (document: EssayDocumentBlock[]) =>
      act(() => replace?.(document)),
    editor: screen.getByRole('textbox'),
    /** What would be saved */
    getBlocks: () => read(),
    getTypes: () => read().map(({ type }) => type),
  };
};
type Editor = ReturnType<typeof renderEditor>;

/** Replaces the text of a block. The editor reads what the browser puts there. */
const type = async (editor: HTMLElement, text: string, selector = 'p') => {
  const block = editor.querySelector(selector) as HTMLElement;
  await act(async () => {
    editor.focus();
    block.textContent = text;
    document.getSelection()?.collapse(block.firstChild, text.length);
    await Promise.resolve();
  });
};

const addBlock = async ({ user, editor }: Editor, name: string) => {
  await type(editor, '/');
  // Without a layout, the menu counts as scrolled out of view
  const menu = await screen.findByRole('listbox', { hidden: true });
  await user.click(await within(menu).findByText(name));
};

const findSettings = () =>
  screen.findByRole('toolbar', { name: 'Block settings', hidden: true });

const pickTopic = async (user: Editor['user'], id: number) => {
  const topic = within(await findSettings()).getByRole('group', {
    name: 'Topic',
  });
  await user.click(within(topic).getByRole('button'));
  await user.click(await screen.findByTestId(`dropdown-item-${id}`));
};

const paragraph = (text: string): EssayDocumentBlock => ({
  id: 'a',
  type: 'paragraph',
  props: {},
  content: [{ type: 'text', text, styles: {} }],
  children: [],
});

describe('essay editor', () => {
  it('shows a newer draft without saving it, and then saves what is typed', async () => {
    const { editor, getBlocks, onChange, replaceDocument } = renderEditor([
      paragraph('Old'),
    ]);
    replaceDocument([
      paragraph('By Claude'),
      { ...paragraph('Added'), id: 'b' },
    ]);
    expect(editor).toHaveTextContent('By Claude');
    expect(editor).toHaveTextContent('Added');
    expect(editor).not.toHaveTextContent('Old');
    expect(onChange).not.toHaveBeenCalled();

    await type(editor, 'Typed after');
    expect(onChange).toHaveBeenCalled();
    expect(getBlocks().slice(0, 2)).toEqual([
      paragraph('Typed after'),
      { ...paragraph('Added'), id: 'b' },
    ]);
  });

  it('saves what is typed', async () => {
    const { editor, getBlocks } = renderEditor([paragraph('Old')]);
    await type(editor, 'New words');
    expect(getBlocks()[0]).toEqual(paragraph('New words'));
  });

  it.each([
    ['Heading 2', 'heading'],
    ['Bullet List', 'bulletListItem'],
    ['Numbered List', 'numberedListItem'],
  ])('adds text blocks: %s', async (name, blockType) => {
    const editor = renderEditor();
    await addBlock(editor, name);
    expect(editor.getTypes()).toContain(blockType);
  });

  it.each([
    ['Timeline', 'timeline'],
    ['Topic list', 'topicList'],
    ['Image', 'essayImage'],
    ['Carousel', 'carousel'],
    ['Custom', 'custom'],
  ])('adds and deletes: %s', async (name, blockType) => {
    const editor = renderEditor();
    await addBlock(editor, name);
    await findSettings();
    expect(editor.getTypes()).toContain(blockType);
    await editor.user.keyboard('{Backspace}');
    expect(editor.getTypes()).not.toContain(blockType);
  });

  it('adds a quote with a reference', async () => {
    const editor = renderEditor();
    await addBlock(editor, 'Quote');
    await type(
      editor.editor,
      'I saw a pillar of light',
      '[data-quote-text] > *'
    );

    const settings = within(await findSettings());
    await editor.user.type(
      settings.getByLabelText('Reference'),
      'JSH 1{Enter}'
    );
    expect(editor.getBlocks()[0]).toMatchObject({
      type: 'sourceQuote',
      content: [{ text: 'I saw a pillar of light' }],
      props: { reference: 'JSH 1' },
    });
  });

  it('shows the events of a topic in a timeline', async () => {
    const editor = renderEditor();
    await addBlock(editor, 'Timeline');
    expect(screen.getByText('Timeline: no topic yet')).toBeInTheDocument();

    await pickTopic(editor.user, 1);
    const events = await within(editor.editor).findAllByRole('listitem');
    expect(events).toHaveLength(8);
    // Events with the same source share its number
    expect(events[1]).toHaveTextContent(/^November 9, 1827.*Harmony, PA\.2$/);
    expect(events[3]).toHaveTextContent(
      /^April 12 to June 14, 1828.*Mormon\.2$/
    );
    expect(events[7]).toHaveTextContent(/7$/);
    expect(editor.getBlocks()[0]).toMatchObject({
      type: 'timeline',
      props: { categoryId: 1, itemIds: '' },
    });
  });

  it('shows a topic list as quote cards', async () => {
    const editor = renderEditor();
    await addBlock(editor, 'Topic list');
    await pickTopic(editor.user, 2);
    await editor.user.click(
      within(await findSettings()).getByRole('checkbox', { hidden: true })
    );
    expect(
      await within(editor.editor).findByText('Seer stone in a hat')
    ).toBeInTheDocument();
    expect(editor.getBlocks()[0]).toMatchObject({
      props: { categoryId: 2, group: true },
    });
  });
});
