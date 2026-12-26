import {
  BlockNoteSchema,
  createHeadingBlockSpec,
  defaultBlockSpecs,
  defaultInlineContentSpecs,
  defaultStyleSpecs,
} from '@blocknote/core';
import { footnoteSpec } from './footnote';
import {
  createCarouselSpec,
  createCustomSpec,
  createEssayImageSpec,
  createSourceQuoteSpec,
  createTopicListSpec,
} from './preview-blocks';
import { createTimelineSpec } from './timeline-block';

/** Everything an essay can contain. Keep this in step with essayDraftSchema. */
export const editorSchema = BlockNoteSchema.create({
  blockSpecs: {
    paragraph: defaultBlockSpecs.paragraph,
    heading: createHeadingBlockSpec({ allowToggleHeadings: false }),
    bulletListItem: defaultBlockSpecs.bulletListItem,
    numberedListItem: defaultBlockSpecs.numberedListItem,
    sourceQuote: createSourceQuoteSpec(),
    timeline: createTimelineSpec(),
    topicList: createTopicListSpec(),
    essayImage: createEssayImageSpec(),
    carousel: createCarouselSpec(),
    custom: createCustomSpec(),
  },
  inlineContentSpecs: { ...defaultInlineContentSpecs, footnote: footnoteSpec },
  styleSpecs: {
    bold: defaultStyleSpecs.bold,
    italic: defaultStyleSpecs.italic,
  },
});

export type EssayEditorInstance = typeof editorSchema.BlockNoteEditor;
