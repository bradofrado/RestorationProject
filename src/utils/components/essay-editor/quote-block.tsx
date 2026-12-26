import { createExtension } from '@blocknote/core';
import { createReactBlockSpec } from '@blocknote/react';
import { useState } from 'react';
import { isWebLink, parseLinks } from '~/utils/essay-document/schema';
import { type Annotation } from '~/utils/types/annotation';
import Button from '../base/buttons/button';
import { CheckboxInput } from '../base/input';
import Modal from '../base/modal';
import { AnnotationList } from '../edit/annotation-list';
import { QuoteCard } from '../event-page/display-list';
import { BlockControls, ControlInput } from './block-controls';

const QuoteLinks = ({
  id,
  links,
  onChange,
}: {
  id: string;
  links: Annotation[];
  onChange: (links: Annotation[]) => void;
}) => {
  // Only while the window is open, so that closing it leaves the quote alone
  const [draft, setDraft] = useState<Annotation[]>();
  const [badLink, setBadLink] = useState<string>();

  const close = () => {
    setDraft(undefined);
    setBadLink(undefined);
  };

  const onConfirm = () => {
    const next = (draft ?? [])
      .map(({ link, note }) => ({ link: link.trim(), note: note?.trim() }))
      .filter(({ link, note }) => link || note);
    const bad = next.find(({ link }) => !isWebLink(link));
    if (bad) {
      setBadLink(bad.link);
      return;
    }
    onChange(next.map(({ link, note }) => (note ? { link, note } : { link })));
    close();
  };

  return (
    <>
      <Button mode="secondary" onClick={() => setDraft(links)}>
        Sources ({links.length})
      </Button>
      {draft && (
        <Modal
          isOpen
          size="md"
          header="Sources for this quote"
          buttons={[
            { label: 'Cancel', mode: 'secondary', handler: close },
            { label: 'Save', mode: 'primary', handler: onConfirm },
          ]}
        >
          <AnnotationList
            id={`links-${id}`}
            links={draft}
            onAdd={() => setDraft([...draft, { link: '' }])}
            onReorder={setDraft}
            onDelete={(i) => setDraft(draft.filter((_, j) => j !== i))}
            onChange={(link, i) =>
              setDraft(draft.map((x, j) => (j === i ? link : x)))
            }
          />
          {badLink !== undefined && (
            <p role="alert" className="mt-2 text-sm text-red">
              {badLink ? `"${badLink}"` : 'Each link'} must start with https://
              or http://
            </p>
          )}
        </Modal>
      )}
    </>
  );
};

export const createSourceQuoteSpec = createReactBlockSpec(
  {
    type: 'sourceQuote',
    content: 'inline',
    propSchema: {
      reference: { default: '' },
      links: { default: '[]' },
      isVerse: { default: false },
    },
  },
  {
    render: ({ block, editor, contentRef }) => (
      <div className="w-full">
        <div contentEditable={false}>
          <BlockControls>
            <ControlInput
              label="Reference"
              className="w-56"
              value={block.props.reference}
              onChange={(reference) =>
                editor.updateBlock(block, { props: { reference } })
              }
            />
            <QuoteLinks
              id={block.id}
              links={parseLinks(block.props.links)}
              onChange={(links) =>
                editor.updateBlock(block, {
                  props: { links: JSON.stringify(links) },
                })
              }
            />
            <label className="flex items-center gap-2">
              <CheckboxInput
                value={block.props.isVerse}
                onChange={(isVerse) =>
                  editor.updateBlock(block, { props: { isVerse } })
                }
              />
              Start a new line at each verse number
            </label>
          </BlockControls>
        </div>
        <QuoteCard
          source={block.props.reference}
          links={parseLinks(block.props.links)}
        >
          <span ref={contentRef} data-quote-text />
        </QuoteCard>
      </div>
    ),
    parse: (element) =>
      element.tagName === 'BLOCKQUOTE'
        ? {
            reference: element.dataset.reference ?? '',
            links: element.dataset.links ?? '[]',
            isVerse: element.dataset.verse === 'true',
          }
        : undefined,
    toExternalHTML: ({ block, contentRef }) => (
      <blockquote
        ref={contentRef}
        data-reference={block.props.reference}
        data-links={block.props.links}
        data-verse={block.props.isVerse}
      />
    ),
  },
  [
    createExtension({
      key: 'source-quote-shortcut',
      inputRules: [
        {
          find: /^>\s$/,
          replace: () => ({ type: 'sourceQuote', props: {} }),
        },
      ],
    }),
  ]
);
