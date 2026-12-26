import { useBlockNoteEditor, useEditorState } from '@blocknote/react';
import {
  autoUpdate,
  limitShift,
  offset,
  shift,
  useFloating,
} from '@floating-ui/react-dom';
import { type KeyboardEvent, useEffect, useMemo, useState } from 'react';
import { CustomSettings } from './custom-block';
import { type editorSchema, type EssayEditorInstance } from './editor-schema';
import { CarouselSettings, EssayImageSettings } from './image-blocks';
import { QuoteSettings } from './quote-block';
import { TopicListSettings, TopicSettings } from './topic-blocks';

type EssayBlock = NonNullable<ReturnType<EssayEditorInstance['getBlock']>>;

const Settings = ({
  block,
  editor,
}: {
  block: EssayBlock;
  editor: EssayEditorInstance;
}) => {
  const { id } = block;
  switch (block.type) {
    case 'sourceQuote':
      return (
        <QuoteSettings
          props={block.props}
          onChange={(props) =>
            editor.updateBlock(id, { type: 'sourceQuote', props })
          }
        />
      );
    case 'timeline':
      return (
        <TopicSettings
          props={block.props}
          onChange={(props) =>
            editor.updateBlock(id, { type: 'timeline', props })
          }
        />
      );
    case 'topicList':
      return (
        <TopicListSettings
          props={block.props}
          onChange={(props) =>
            editor.updateBlock(id, { type: 'topicList', props })
          }
        />
      );
    case 'essayImage':
      return (
        <EssayImageSettings
          props={block.props}
          onChange={(props) =>
            editor.updateBlock(id, { type: 'essayImage', props })
          }
        />
      );
    case 'carousel':
      return (
        <CarouselSettings
          props={block.props}
          onChange={(props) =>
            editor.updateBlock(id, { type: 'carousel', props })
          }
        />
      );
    case 'custom':
      return (
        <CustomSettings
          props={block.props}
          onChange={(props) =>
            editor.updateBlock(id, { type: 'custom', props })
          }
        />
      );
    default:
      return null;
  }
};

/** The selected block without text, or the quote that the cursor is in */
const getSelectedId = (editor: EssayEditorInstance) => {
  const { selection } = editor.prosemirrorState;
  const { block } = editor.getTextCursorPosition();
  if (block.type === 'sourceQuote') {
    // Selected words get the toolbar with bold, italic and links instead
    return selection.empty ? block.id : undefined;
  }
  return 'node' in selection && block.content === undefined
    ? block.id
    : undefined;
};

/** Menus and windows that the settings open are outside of the editor */
const isPartOfEditor = (event: Event) =>
  // A menu is already gone after a click on it, but is still in the path
  event
    .composedPath()
    .some(
      (target) =>
        target instanceof Element &&
        target.matches('.bn-container, #headlessui-portal-root')
    );

const useSettingsBlock = (editor: EssayEditorInstance) => {
  const [id, setId] = useState<string>();

  useEffect(() => {
    const update = () => {
      // Using the settings takes the focus, and must not close them
      if (editor.isFocused()) setId(getSelectedId(editor));
    };
    const onLeave = (event: Event) => {
      if (!isPartOfEditor(event)) setId(undefined);
    };
    const stopSelection = editor.onSelectionChange(update);
    const stopFocus = editor.onFocusChange(update);
    // Not pointerdown, which comes before an input saves what was typed
    document.addEventListener('click', onLeave);
    document.addEventListener('focusin', onLeave);
    return () => {
      stopSelection();
      stopFocus();
      document.removeEventListener('click', onLeave);
      document.removeEventListener('focusin', onLeave);
    };
  }, [editor]);

  const block = useEditorState({
    editor,
    selector: ({ editor }) => (id ? editor.getBlock(id) : undefined),
  });
  return [block, () => setId(undefined)] as const;
};

/** The bar with the save status, which stays at the top of the window */
const getBarHeight = () =>
  document.querySelector<HTMLElement>('[data-essay-bar]')?.offsetHeight ?? 0;

/** The settings of the selected block. BlockNote's toolbar is only for text. */
export const BlockSettingsPopup = () => {
  const editor = useBlockNoteEditor<
    typeof editorSchema.blockSchema,
    typeof editorSchema.inlineContentSchema,
    typeof editorSchema.styleSchema
  >();
  const [block, close] = useSettingsBlock(editor);
  const id = block?.id;

  const reference = useMemo(() => {
    const contextElement = editor.domElement;
    if (!id || !contextElement) return null;
    return {
      contextElement,
      // Found each time, because a change can replace the element
      getBoundingClientRect: () =>
        (
          contextElement.querySelector(
            `.bn-block[data-id="${id}"] [data-content-type]`
          ) ?? contextElement
        ).getBoundingClientRect(),
    };
  }, [editor, id]);

  const { refs, floatingStyles, update } = useFloating({
    placement: 'top-start',
    elements: { reference: reference as unknown as Element | null },
    middleware: [
      offset(8),
      // Stays in view, below the bar, next to a block taller than it
      shift(() => ({
        crossAxis: true,
        padding: { top: getBarHeight() + 12, left: 8, right: 8 },
        limiter: limitShift(),
      })),
    ],
    whileElementsMounted: autoUpdate,
  });

  // A different picture or topic can move the block
  useEffect(update, [block, update]);

  useEffect(() => {
    const element = editor.domElement;
    if (!id || !element) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') close();
      if (event.key === 'Tab' && !event.shiftKey) {
        event.preventDefault();
        event.stopPropagation();
        refs.floating.current
          ?.querySelector<HTMLElement>('button, input')
          ?.focus();
      }
    };
    element.addEventListener('keydown', onKeyDown, true);
    return () => element.removeEventListener('keydown', onKeyDown, true);
  });

  if (!block) return null;

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    // React also sends the key presses of menus and windows opened from here
    const target = event.target as HTMLElement;
    if (!event.currentTarget.contains(target)) return;
    if (event.key === 'Escape') {
      editor.focus();
      close();
    }
    const isText = target.matches('input:not([type=checkbox])');
    if ((event.metaKey || event.ctrlKey) && event.key === 'z' && !isText) {
      event.preventDefault();
      if (event.shiftKey) editor.redo();
      else editor.undo();
    }
  };

  return (
    <div
      key={block.id}
      ref={refs.setFloating}
      style={floatingStyles}
      role="toolbar"
      aria-label="Block settings"
      onKeyDown={onKeyDown}
      className="z-[4] flex w-max max-w-[min(100%,calc(100vw-16px))] flex-wrap items-center gap-2 rounded-lg border border-rule bg-white p-2 font-sans text-sm leading-normal text-ink shadow-md"
    >
      <Settings block={block} editor={editor} />
    </div>
  );
};
