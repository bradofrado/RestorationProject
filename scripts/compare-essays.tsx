import { decode } from 'entities';
import { type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RenderDocument } from '~/utils/components/event-page/render-document';
import { RenderPage } from '~/utils/components/event-page/render-page';
import { type Footnote, getEssay } from '~/utils/essay';
import { toBlockData } from '~/utils/essay-document/block-data';
import { fixLink } from '~/utils/essay-document/convert-blocks';
import { type EssayNode, getDocumentEssay } from '~/utils/essay-document/essay';
import {
  type EssayDocumentBlock,
  flattenBlocks,
} from '~/utils/essay-document/schema';
import { selectItems } from '~/utils/timeline-items';
import { type ComponentSettings, type EventPage } from '~/utils/types/page';
import { type TimelineCategory } from '~/utils/types/timeline';

/**
 * Compares an essay in the old blocks with its document. It renders each with
 * the components that readers get, and compares what they would see.
 */

/** One line for each piece of text or image, in reading order */
const getLines = (html: string) =>
  html
    .replace(/<style[\s\S]*?<\/style>/g, '')
    .replace(/<img[^>]*>/g, (tag) => {
      const get = (name: string) =>
        new RegExp(` ${name}="([^"]*)"`).exec(tag)?.[1] ?? '';
      return `\n(image ${get('src')} ${get('alt')})\n`;
    })
    // The old page lost some spaces between a footnote and the next bold word
    .replace(/<\/sup>\s*/g, '</sup> ')
    .replace(/<\/?(?:a|b|i|sup|span)\b[^>]*>/g, '')
    .replace(/<[^>]*>/g, '\n')
    .split('\n')
    .map((line) => decode(line).replace(/\s+/g, ' ').trim())
    .filter(Boolean);

const describeEvents = (
  component: string,
  categoryId: number,
  itemIds: number[] | undefined,
  categories: TimelineCategory[]
) => {
  const category = categories.find(({ id }) => id === categoryId);
  const ids = selectItems(category?.items ?? [], itemIds).map(({ id }) => id);
  // Tells "every event" apart from a list of all the current ones
  return `${component} of topic ${categoryId}, ${
    itemIds ? 'chosen' : 'all'
  } events: ${ids.join(', ')}`;
};

const hasEvents = (component: string, content: string) =>
  component === 'Timeline' || (component === 'List' && content !== 'custom');

const isEmptyList = ({ component, data }: ComponentSettings) =>
  component === 'List' &&
  data.content === 'custom' &&
  !(JSON.parse(data.properties || '{}') as { items?: string[] }).items?.length;

const describe = (
  element: ReactElement,
  essay: {
    headerIds: string[];
    contents: { id: string; label: string }[];
    footnotes: Footnote[];
  },
  events: string[]
) => ({
  text: getLines(renderToStaticMarkup(element)),
  'header ids': essay.headerIds,
  contents: essay.contents.map(({ id, label }) => `${id}: ${label}`),
  footnotes: essay.footnotes.map(({ number, source }) =>
    // The copy repairs "&amp;" in links on purpose, so that is no difference
    [number, source.title, fixLink(source.link), source.note ?? ''].join(' | ')
  ),
  events,
});

const describePage = (page: EventPage, categories: TimelineCategory[]) => {
  const essay = getEssay(page, categories);
  return describe(
    <RenderPage page={page} categories={categories} />,
    {
      ...essay,
      headerIds: essay.blocks.flatMap(({ headerId }) => headerId ?? []),
    },
    page.settings
      .filter(({ component, data }) => hasEvents(component, data.content))
      .map(({ component, data }) => {
        const { timelineItemIds } = JSON.parse(data.properties || '{}') as {
          timelineItemIds?: number[];
        };
        return describeEvents(
          component,
          Number(data.content) || 0,
          timelineItemIds,
          categories
        );
      })
  );
};

const getHeaderIds = (nodes: EssayNode[]): string[] =>
  nodes.flatMap((node) => {
    switch (node.type) {
      case 'heading':
        return node.id;
      case 'indented':
        return getHeaderIds(node.nodes);
      case 'list':
        return node.items.flatMap(({ nodes }) => getHeaderIds(nodes));
      default:
        return [];
    }
  });

const describeDocument = (
  page: EventPage,
  blocks: EssayDocumentBlock[],
  categories: TimelineCategory[]
) => {
  const essay = getDocumentEssay(page, blocks, categories);
  return describe(
    <RenderDocument page={page} blocks={blocks} categories={categories} />,
    { ...essay, headerIds: getHeaderIds(essay.nodes) },
    flattenBlocks(blocks).flatMap((block) => {
      if (block.type !== 'timeline' && block.type !== 'topicList') return [];
      const { component, content, settings } = toBlockData(block);
      return describeEvents(
        component,
        Number(content),
        settings.timelineItemIds as number[] | undefined,
        categories
      );
    })
  );
};

/** Describes every difference. An empty array means that they are the same. */
export const compareEssay = (
  page: EventPage,
  document: EssayDocumentBlock[],
  categories: TimelineCategory[]
): string[] => {
  // A list without items only shows "List is empty", and has nothing to copy
  const settings = page.settings.filter((block) => !isEmptyList(block));
  const before = describePage({ ...page, settings }, categories);
  const after = describeDocument(page, document, categories);

  return (Object.keys(before) as (keyof typeof before)[]).flatMap((part) => {
    const length = Math.max(before[part].length, after[part].length);
    const i = Array.from({ length }).findIndex(
      (_, i) => before[part][i] !== after[part][i]
    );
    // Everything after the first difference is often only shifted
    return i < 0
      ? []
      : `${part}, line ${i + 1}:\n    old: ${
          before[part][i] ?? '(nothing)'
        }\n    new: ${after[part][i] ?? '(nothing)'}`;
  });
};
