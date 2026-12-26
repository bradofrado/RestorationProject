import { comparable, createIds, type Footnote, getFootnotes } from '../essay';
import { FOOTNOTES_ID } from '../footnotes-id';
import { type EventPage } from '../types/page';
import { type TimelineCategory } from '../types/timeline';
import { getDocumentCitations } from './citations';
import { type EssayDocumentBlock, type Inline } from './schema';

type BlockOf<T extends EssayDocumentBlock['type']> = Extract<
  EssayDocumentBlock,
  { type: T }
>;
export type SettingsBlock = BlockOf<
  'timeline' | 'topicList' | 'essayImage' | 'carousel' | 'custom'
>;

/** The blocks of an essay, grouped the way that readers see them */
export type EssayNode =
  | { type: 'heading'; id: string; level: number; content: Inline[] }
  | { type: 'paragraph'; content: Inline[] }
  | {
      type: 'list';
      isNumbered: boolean;
      start?: number;
      items: { content: Inline[]; nodes: EssayNode[] }[];
    }
  /** Quotes that follow each other, so that their cards share a row */
  | { type: 'quotes'; quotes: BlockOf<'sourceQuote'>[] }
  | { type: 'settings'; block: SettingsBlock }
  | { type: 'indented'; nodes: EssayNode[] };

export interface DocumentEssay {
  nodes: EssayNode[];
  contents: { id: string; label: string }[];
  footnotes: Footnote[];
}

const toPlainText = (content: Inline[]): string =>
  content
    .map((item) =>
      item.type === 'text'
        ? item.text
        : item.type === 'link'
        ? toPlainText(item.content)
        : ''
    )
    .join('');

const isSameText = (content: Inline[], text: string) =>
  content.every(({ type }) => type !== 'footnote') &&
  comparable(toPlainText(content)) === comparable(text);

/** Leaves out the blocks that repeat the title and description of the page */
const withoutIntroduction = (
  { title, description }: Pick<EventPage, 'title' | 'description'>,
  blocks: EssayDocumentBlock[]
) => {
  const [first, ...rest] = blocks;
  if (
    first?.type !== 'heading' ||
    first.children.length ||
    (first.props.level !== 1 && !isSameText(first.content, title))
  ) {
    return blocks;
  }

  const next = rest[0];
  return next?.type === 'paragraph' &&
    !next.children.length &&
    isSameText(next.content, description)
    ? rest.slice(1)
    : rest;
};

const isEmptyParagraph = (block: EssayDocumentBlock) =>
  block.type === 'paragraph' &&
  !block.children.length &&
  isSameText(block.content, '') &&
  !toPlainText(block.content).trim();

/** The editor always keeps an empty paragraph to type in at the end */
const withoutEmptyEnd = (blocks: EssayDocumentBlock[]) => {
  let length = blocks.length;
  while (length && isEmptyParagraph(blocks[length - 1]!)) length--;
  return blocks.slice(0, length);
};

/** Works out everything about an essay that depends on more than one block */
export const getDocumentEssay = (
  page: Pick<EventPage, 'title' | 'description'>,
  blocks: EssayDocumentBlock[],
  categories: TimelineCategory[]
): DocumentEssay => {
  const body = withoutEmptyEnd(withoutIntroduction(page, blocks));
  const footnotes = getFootnotes(getDocumentCitations(body, categories));
  const createId = createIds();
  const contents: DocumentEssay['contents'] = [];

  const toNodes = (blocks: EssayDocumentBlock[]) => {
    const nodes: EssayNode[] = [];
    for (const block of blocks) {
      const last = nodes[nodes.length - 1];

      if (
        block.type === 'bulletListItem' ||
        block.type === 'numberedListItem'
      ) {
        const isNumbered = block.type === 'numberedListItem';
        const item = {
          content: block.content,
          nodes: toNodes(block.children),
        };
        if (last?.type === 'list' && last.isNumbered === isNumbered) {
          last.items.push(item);
        } else {
          const start = isNumbered ? block.props.start : undefined;
          nodes.push({ type: 'list', isNumbered, start, items: [item] });
        }
        continue;
      }

      switch (block.type) {
        case 'heading': {
          const { level } = block.props;
          const label = toPlainText(block.content);
          const id = createId(label);
          if (level <= 2) contents.push({ id, label });
          nodes.push({ type: 'heading', id, level, content: block.content });
          break;
        }
        case 'paragraph':
          nodes.push({ type: 'paragraph', content: block.content });
          break;
        case 'sourceQuote':
          if (last?.type === 'quotes') last.quotes.push(block);
          else nodes.push({ type: 'quotes', quotes: [block] });
          break;
        default:
          nodes.push({ type: 'settings', block });
      }
      if (block.children.length) {
        nodes.push({ type: 'indented', nodes: toNodes(block.children) });
      }
    }
    return nodes;
  };

  const nodes = toNodes(body);
  if (footnotes.length) contents.push({ id: FOOTNOTES_ID, label: 'Footnotes' });
  return { nodes, contents, footnotes };
};

/** Starts a new verse at every number, which stays at the start of the verse */
export const splitVerses = (content: Inline[]): Inline[][] => {
  const verses: Inline[][] = [];
  for (const item of content) {
    const parts =
      item.type === 'text'
        ? // Numbers between brackets are part of the text of a verse
          item.text
            .split(/(?=\b\d+)(?![^\[]*\])/g)
            .filter(Boolean)
            .map((text) => ({ ...item, text }))
        : [item];
    parts.forEach((part, i) => {
      const last = verses[verses.length - 1];
      const isNew = part.type === 'text' && (i > 0 || /^\d/.test(part.text));
      if (isNew || !last) verses.push([part]);
      else last.push(part);
    });
  }
  return verses;
};
