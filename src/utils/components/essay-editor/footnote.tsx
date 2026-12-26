import { createReactInlineContentSpec } from '@blocknote/react';
import { useContext, useRef } from 'react';
import { type Annotation } from '~/utils/types/annotation';
import { FootnoteContext } from './footnote-context';

interface FootnoteButtonProps {
  footnote: Annotation;
  onSave: (footnote: Required<Annotation>) => void;
  onDelete: () => void;
}

const FootnoteButton = ({
  footnote,
  onSave,
  onDelete,
}: FootnoteButtonProps) => {
  const { getNumber, openForm } = useContext(FootnoteContext);
  const ref = useRef<HTMLButtonElement>(null);
  const number = getNumber(footnote);

  return (
    <button
      ref={ref}
      type="button"
      aria-label={`Edit footnote ${number ?? ''}`}
      className="relative -top-[0.4em] mx-px rounded px-0.5 font-sans text-[13px] font-semibold leading-none text-red hover:bg-tint"
      onClick={() =>
        openForm({
          footnote,
          getRect: () => ref.current?.getBoundingClientRect() ?? new DOMRect(),
          onSave,
          onDelete,
        })
      }
    >
      {number ?? '*'}
    </button>
  );
};

export const footnoteSpec = createReactInlineContentSpec(
  {
    type: 'footnote',
    content: 'none',
    propSchema: { link: { default: '' }, note: { default: '' } },
  },
  {
    render: ({ inlineContent, updateInlineContent, editor, node, getPos }) => (
      <FootnoteButton
        footnote={inlineContent.props}
        onSave={(props) => updateInlineContent({ type: 'footnote', props })}
        onDelete={() => {
          const position = getPos();
          if (position === undefined) return;
          editor.transact((tr) =>
            tr.delete(position, position + node.nodeSize)
          );
          editor.focus();
        }}
      />
    ),
    // Copies use this too. The outer element keeps the link and note, because
    // the editor would read a link on its own as an ordinary link.
    toExternalHTML: ({ inlineContent: { props } }) => (
      <sup data-footnote-link={props.link} data-footnote-note={props.note}>
        <a href={props.link} title={props.note}>
          [source]
        </a>
      </sup>
    ),
    parse: (element) =>
      element.dataset.footnoteLink === undefined
        ? undefined
        : {
            link: element.dataset.footnoteLink,
            note: element.dataset.footnoteNote ?? '',
          },
  }
);
