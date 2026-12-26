import { createReactBlockSpec } from '@blocknote/react';
import { parseLinks } from '~/utils/essay-document/schema';
import { QuoteCard } from '../event-page/display-list';
import { BlockPreview } from './block-preview';

/**
 * Blocks that show in the editor and can be moved or deleted, but whose
 * settings cannot be changed yet.
 */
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
    render: ({ block, contentRef }) => (
      <div className="flex w-full">
        <QuoteCard
          source={block.props.reference}
          links={parseLinks(block.props.links)}
        >
          <span ref={contentRef} />
        </QuoteCard>
      </div>
    ),
  }
);

export const createTopicListSpec = createReactBlockSpec(
  {
    type: 'topicList',
    content: 'none',
    propSchema: {
      categoryId: { default: 0 },
      itemIds: { default: '' },
      group: { default: false },
    },
  },
  { render: ({ block }) => <BlockPreview block={block} /> }
);

export const createEssayImageSpec = createReactBlockSpec(
  {
    type: 'essayImage',
    content: 'none',
    propSchema: {
      url: { default: '' },
      alt: { default: '' },
      height: { default: 200 },
    },
  },
  { render: ({ block }) => <BlockPreview block={block} /> }
);

export const createCarouselSpec = createReactBlockSpec(
  {
    type: 'carousel',
    content: 'none',
    propSchema: { images: { default: '[]' }, height: { default: 200 } },
  },
  { render: ({ block }) => <BlockPreview block={block} /> }
);

export const createCustomSpec = createReactBlockSpec(
  { type: 'custom', content: 'none', propSchema: { name: { default: '' } } },
  { render: ({ block }) => <BlockPreview block={block} /> }
);
