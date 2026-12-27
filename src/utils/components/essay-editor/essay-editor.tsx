'use client';

import '@blocknote/ariakit/style.css';
import { BlockNoteView } from '@blocknote/ariakit';
import {
  filterSuggestionItems,
  insertOrUpdateBlockForSlashMenu,
} from '@blocknote/core/extensions';
import {
  BasicTextStyleButton,
  BlockTypeSelect,
  CreateLinkButton,
  DragHandleMenu,
  FormattingToolbar,
  FormattingToolbarController,
  getDefaultReactSlashMenuItems,
  RemoveBlockItem,
  SideMenu,
  SideMenuController,
  SuggestionMenuController,
  useComponentsContext,
  useCreateBlockNote,
  useEditorState,
} from '@blocknote/react';
import {
  BoxIcon,
  ClockIcon,
  ImageIcon,
  ImagesIcon,
  ListIcon,
  QuoteIcon,
  SuperscriptIcon,
} from 'lucide-react';
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { getDocumentCitations } from '~/utils/essay-document/citations';
import {
  extractFootnotes,
  insertFootnotes,
} from '~/utils/essay-document/markdown-footnotes';
import {
  essayDocumentSchema,
  isWebLink,
  type EssayDocumentBlock,
} from '~/utils/essay-document/schema';
import { type Footnote, getFootnotes } from '~/utils/essay';
import { CategoryProvider } from '~/utils/services/TimelineService';
import { type TimelineCategory } from '~/utils/types/timeline';
import { AnnotationLinkProvider } from '../event-page/annotation-provider';
import { BlockSettingsPopup } from './block-settings-popup';
import { editorSchema, type EssayEditorInstance } from './editor-schema';
import {
  createGetNumber,
  FootnoteContext,
  type FootnoteForm,
} from './footnote-context';
import { FootnotePopup } from './footnote-popup';

interface EssayEditorProps {
  initialDocument: EssayDocumentBlock[];
  categories: TimelineCategory[];
  /** Call `getDocument` for the document, which throws if it is not valid */
  onChange: (getDocument: () => EssayDocumentBlock[]) => void;
  /** Gives a function that shows a newer draft, without calling `onChange` */
  onReady?: (replaceDocument: ReplaceDocument) => void;
}

export type ReplaceDocument = (document: EssayDocumentBlock[]) => void;

/** Keeps the cursor in the same block, and the change out of the undo history */
const replaceDocument = (
  editor: EssayEditorInstance,
  document: EssayDocumentBlock[]
) => {
  const cursorId = editor.isFocused()
    ? editor.getTextCursorPosition().block.id
    : undefined;
  editor.transact((tr) => {
    tr.setMeta('addToHistory', false);
    editor.replaceBlocks(
      editor.document,
      // BlockNote needs at least one block
      document.length ? document : [{ type: 'paragraph' }]
    );
  });
  if (cursorId && editor.getBlock(cursorId)) {
    editor.setTextCursorPosition(cursorId, 'end');
  }
};

/** Text looks the same as in a published essay */
const editorClass = [
  '[&_.bn-editor]:font-sans [&_.bn-editor]:text-[16px]',
  '[&_.bn-editor]:leading-[1.7] [&_.bn-editor]:text-ink',
  '[&_.bn-editor]:!outline-none',
  '[&_[data-content-type=heading]]:font-serif',
  '[&_[data-content-type=heading]]:!text-[18px]',
  '[&_[data-content-type=heading]]:!leading-tight',
  '[&_[data-content-type=heading]_*]:!font-normal',
  // Headers have no level attribute when they use the default, level 1
  '[&_[data-content-type=heading]:not([data-level])]:!text-[clamp(36px,4vw,42px)]',
  '[&_[data-level="1"]]:!text-[clamp(36px,4vw,42px)]',
  '[&_[data-level="2"]]:!text-[28px] [&_[data-level="3"]]:!text-[22px]',
  // The hint for an empty block goes beside a quote's card, so draw it inside
  '[&_[data-content-type=sourceQuote]]:after:!content-none',
  '[&_.bn-has-placeholder_[data-quote-text]]:before:pointer-events-none',
  '[&_.bn-has-placeholder_[data-quote-text]]:before:float-left',
  '[&_.bn-has-placeholder_[data-quote-text]]:before:h-0',
  '[&_.bn-has-placeholder_[data-quote-text]]:before:italic',
  '[&_.bn-has-placeholder_[data-quote-text]]:before:text-grey',
  "[&_.bn-has-placeholder_[data-quote-text]]:before:content-['Type_the_quote']",
].join(' ');

const readDocument = (editor: EssayEditorInstance) =>
  essayDocumentSchema.parse(editor.document);

const useFootnotes = (
  initialDocument: EssayDocumentBlock[],
  categories: TimelineCategory[]
) => {
  const number = (blocks: EssayDocumentBlock[]) =>
    getFootnotes(getDocumentCitations(blocks, categories));
  const [footnotes, setFootnotes] = useState(() => number(initialDocument));

  const update = (blocks: EssayDocumentBlock[]) =>
    setFootnotes((previous) => {
      const next = number(blocks);
      // Typing rarely changes the numbers, so this avoids drawing them again
      const isSame =
        next.length === previous.length &&
        next.every(({ key }, i) => key === previous[i]?.key);
      return isSame ? previous : next;
    });
  return [footnotes, update] as const satisfies readonly [Footnote[], unknown];
};

const addFootnote = (
  editor: EssayEditorInstance,
  openForm: (form: FootnoteForm) => void
) => {
  // After the selected words, instead of replacing them
  const position = editor.prosemirrorState.selection.to;
  const { left, top, bottom } = editor.prosemirrorView.coordsAtPos(position);
  openForm({
    footnote: { link: '' },
    getRect: () => new DOMRect(left, top, 0, bottom - top),
    onSave: (props) => {
      editor.focus();
      editor._tiptapEditor.commands.setTextSelection(position);
      editor.insertInlineContent([{ type: 'footnote', props }], {
        updateSelection: true,
      });
    },
  });
};

const getBlockItems = (editor: EssayEditorInstance) =>
  (
    [
      {
        type: 'sourceQuote',
        title: 'Quote',
        subtext: 'With its reference and sources',
        aliases: ['blockquote', 'scripture', 'verse'],
        Icon: QuoteIcon,
      },
      {
        type: 'timeline',
        title: 'Timeline',
        subtext: 'Events from a topic',
        aliases: ['events', 'dates'],
        Icon: ClockIcon,
      },
      {
        type: 'topicList',
        title: 'Topic list',
        subtext: 'Events from a topic, as a list or quote cards',
        aliases: ['events', 'quotes', 'cards'],
        Icon: ListIcon,
      },
      {
        type: 'essayImage',
        title: 'Image',
        subtext: 'One picture',
        aliases: ['picture', 'photo'],
        Icon: ImageIcon,
      },
      {
        type: 'carousel',
        title: 'Carousel',
        subtext: 'Several pictures',
        aliases: ['images', 'pictures', 'slideshow'],
        Icon: ImagesIcon,
      },
      {
        type: 'custom',
        title: 'Custom',
        subtext: 'Such as the names heatmap',
        aliases: ['component', 'heatmap'],
        Icon: BoxIcon,
      },
    ] as const
  ).map(({ type, title, subtext, aliases, Icon }) => ({
    title,
    subtext,
    aliases: [...aliases],
    group: 'Essay',
    icon: <Icon size={18} />,
    onItemClick: () => {
      const { id } = insertOrUpdateBlockForSlashMenu(editor, { type });
      // Selects it, which shows its settings
      editor.setTextCursorPosition(id);
    },
  }));

/** Markdown footnotes are the one part of markdown BlockNote does not know */
const pasteFootnotes = (event: ClipboardEvent, editor: EssayEditorInstance) => {
  const data = event.clipboardData;
  // Text copied from an essay already has its footnotes
  if (!data || data.types.includes('blocknote/html')) return false;
  const pasted = extractFootnotes(
    data.getData('text/markdown') || data.getData('text/plain')
  );
  if (!pasted) return false;

  const blocks = editor.tryParseMarkdownToBlocks(pasted.markdown);
  editor.pasteHTML(
    editor.blocksToFullHTML(insertFootnotes(blocks, pasted.footnotes)),
    true
  );
  return true;
};

const FootnoteToolbarButton = ({ editor }: { editor: EssayEditorInstance }) => {
  const { openForm } = useContext(FootnoteContext);
  const Components = useComponentsContext();
  if (!Components) return null;

  return (
    <Components.FormattingToolbar.Button
      label="Add footnote"
      mainTooltip="Add footnote"
      icon={<SuperscriptIcon size={16} />}
      onClick={() => addFootnote(editor, openForm)}
    />
  );
};

const TextToolbar = ({ editor }: { editor: EssayEditorInstance }) => {
  const isBlockSelected = useEditorState({
    editor,
    selector: ({ editor }) => 'node' in editor.prosemirrorState.selection,
  });
  // BlockSettingsPopup is for those
  if (isBlockSelected) return null;

  return (
    <FormattingToolbar>
      <BlockTypeSelect key="type" />
      <BasicTextStyleButton key="bold" basicTextStyle="bold" />
      <BasicTextStyleButton key="italic" basicTextStyle="italic" />
      <CreateLinkButton key="link" />
      <FootnoteToolbarButton key="footnote" editor={editor} />
    </FormattingToolbar>
  );
};

const EssayDragHandleMenu = () => (
  <DragHandleMenu>
    <RemoveBlockItem>Delete</RemoveBlockItem>
  </DragHandleMenu>
);

const EssaySideMenu = () => <SideMenu dragHandleMenu={EssayDragHandleMenu} />;

/** Do not import this from a page that readers use. It includes BlockNote. */
const EssayEditor = ({
  initialDocument,
  categories,
  onChange,
  onReady,
}: EssayEditorProps) => {
  const [footnotes, updateFootnotes] = useFootnotes(
    initialDocument,
    categories
  );
  const [form, setForm] = useState<FootnoteForm>();
  const editor = useCreateBlockNote({
    schema: editorSchema,
    // BlockNote needs at least one block
    initialContent: initialDocument.length ? initialDocument : undefined,
    links: { isValidLink: isWebLink },
    pasteHandler: ({ event, editor, defaultPasteHandler }) =>
      pasteFootnotes(event, editor as EssayEditorInstance) ||
      defaultPasteHandler(),
  });

  const isReplacing = useRef(false);
  useEffect(() => {
    onReady?.((document) => {
      isReplacing.current = true;
      try {
        replaceDocument(editor, document);
      } finally {
        isReplacing.current = false;
      }
    });
    // Only once for each editor
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  const footnoteContext = useMemo(
    () => ({ getNumber: createGetNumber(footnotes), openForm: setForm }),
    [footnotes]
  );

  const Toolbar = useCallback(() => <TextToolbar editor={editor} />, [editor]);

  const getSlashMenuItems = (query: string) =>
    Promise.resolve(
      filterSuggestionItems(
        [
          ...getDefaultReactSlashMenuItems(editor).filter(
            // The emoji picker is turned off
            ({ title }) => title !== editor.dictionary.slash_menu.emoji.title
          ),
          {
            title: 'Footnote',
            subtext: 'Cite a source here',
            aliases: ['citation', 'source', 'reference'],
            group: 'Essay',
            icon: <SuperscriptIcon size={18} />,
            onItemClick: () => addFootnote(editor, setForm),
          },
          ...getBlockItems(editor),
        ],
        query
      )
    );

  return (
    <CategoryProvider categories={categories}>
      <AnnotationLinkProvider footnotes={footnotes}>
        <FootnoteContext.Provider value={footnoteContext}>
          <BlockNoteView
            editor={editor}
            theme="light"
            onChange={() => {
              updateFootnotes(readDocument(editor));
              if (!isReplacing.current) onChange(() => readDocument(editor));
            }}
            formattingToolbar={false}
            slashMenu={false}
            sideMenu={false}
            emojiPicker={false}
            className={editorClass}
          >
            <FormattingToolbarController formattingToolbar={Toolbar} />
            <BlockSettingsPopup />
            <SideMenuController sideMenu={EssaySideMenu} />
            <SuggestionMenuController
              triggerCharacter="/"
              getItems={getSlashMenuItems}
            />
          </BlockNoteView>
          {form && (
            <FootnotePopup form={form} onClose={() => setForm(undefined)} />
          )}
        </FootnoteContext.Provider>
      </AnnotationLinkProvider>
    </CategoryProvider>
  );
};

export default EssayEditor;
