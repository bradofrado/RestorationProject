import { groupBySubcategory, selectItems } from '../timeline-items';
import { type Annotation } from '../types/annotation';
import { type TimelineCategory } from '../types/timeline';
import {
  type EssayDocumentBlock,
  flattenBlocks,
  type Inline,
  parseItemIds,
  parseLinks,
} from './schema';

const getInlineCitations = (content: Inline[]): Annotation[] =>
  content.flatMap((item) => (item.type === 'footnote' ? item.props : []));

const getItems = (
  props: { categoryId: number; itemIds: string },
  categories: TimelineCategory[]
) =>
  selectItems(
    categories.find(({ id }) => id === props.categoryId)?.items ?? [],
    parseItemIds(props.itemIds)
  );

/** Everything an essay cites, in reading order. Repeats are included. */
export const getDocumentCitations = (
  blocks: EssayDocumentBlock[],
  categories: TimelineCategory[]
): Annotation[] =>
  flattenBlocks(blocks).flatMap((block): Annotation[] => {
    switch (block.type) {
      case 'sourceQuote':
        return [
          ...getInlineCitations(block.content),
          ...parseLinks(block.props.links),
        ];
      case 'timeline':
        return getItems(block.props, categories)
          .filter(({ date }) => date)
          .flatMap(({ links }) => links);
      case 'topicList': {
        const items = getItems(block.props, categories);
        return (
          block.props.group
            ? groupBySubcategory(items).flatMap(({ items }) => items)
            : items
        ).flatMap(({ links }) => links);
      }
      default:
        return 'content' in block ? getInlineCitations(block.content) : [];
    }
  });
