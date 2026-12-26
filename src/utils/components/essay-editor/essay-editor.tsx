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
} from '@blocknote/react';
import { ClockIcon, SuperscriptIcon } from 'lucide-react';
import { useCallback, useContext, useMemo, useState } from 'react';
import { getDocumentCitations } from '~/utils/essay-document/citations';
import {
  essayDocumentSchema,
  isWebLink,
  type EssayDocumentBlock,
} from '~/utils/essay-document/schema';
import { type Footnote, getFootnotes } from '~/utils/essay';
import { CategoryProvider } from '~/utils/services/TimelineService';
import { type TimelineCategory } from '~/utils/types/timeline';
import { AnnotationLinkProvider } from '../event-page/annotation-provider';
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
}

/** Text looks the same as in a published essay */
const editorClass = [
  '[&_.bn-editor]:font-serif [&_.bn-editor]:text-[19px]',
  '[&_.bn-editor]:leading-[1.7] [&_.bn-editor]:text-ink',
  '[&_.bn-editor]:!outline-none',
  '[&_[data-content-type=heading]]:!text-xl',
  '[&_[data-content-type=heading]]:!leading-tight',
  '[&_[data-content-type=heading]_*]:!font-normal',
  // Headers have no level attribute when they use the default, level 1
  '[&_[data-content-type=heading]:not([data-level])]:!text-[32px]',
  '[&_[data-level="1"]]:!text-[32px] [&_[data-level="2"]]:!text-[32px]',
  '[&_[data-level="3"]]:!text-2xl',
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
  });

  const footnoteContext = useMemo(
    () => ({ getNumber: createGetNumber(footnotes), openForm: setForm }),
    [footnotes]
  );

  const Toolbar = useCallback(
    () => (
      <FormattingToolbar>
        <BlockTypeSelect key="type" />
        <BasicTextStyleButton key="bold" basicTextStyle="bold" />
        <BasicTextStyleButton key="italic" basicTextStyle="italic" />
        <CreateLinkButton key="link" />
        <FootnoteToolbarButton key="footnote" editor={editor} />
      </FormattingToolbar>
    ),
    [editor]
  );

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
          {
            title: 'Timeline',
            subtext: 'Events from a topic',
            aliases: ['events', 'dates'],
            group: 'Essay',
            icon: <ClockIcon size={18} />,
            onItemClick: () =>
              insertOrUpdateBlockForSlashMenu(editor, { type: 'timeline' }),
          },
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
              onChange(() => readDocument(editor));
            }}
            formattingToolbar={false}
            slashMenu={false}
            sideMenu={false}
            emojiPicker={false}
            className={editorClass}
          >
            <FormattingToolbarController formattingToolbar={Toolbar} />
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
