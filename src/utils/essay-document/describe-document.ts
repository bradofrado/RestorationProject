import {
  type EssayDocumentBlock,
  type Inline,
  parseImages,
  parseItemIds,
  parseLinks,
} from './schema';

const describeText = (content: Inline[]): string =>
  content
    .map((item) => {
      switch (item.type) {
        case 'text': {
          const { bold, italic } = item.styles;
          const mark = `${bold ? '**' : ''}${italic ? '*' : ''}`;
          return `${mark}${item.text}${Array.from(mark).reverse().join('')}`;
        }
        case 'link':
          return `[${describeText(item.content)}](${item.href})`;
        case 'footnote':
          return `[Footnote: ${[item.props.note, item.props.link]
            .filter(Boolean)
            .join(', ')}]`;
      }
    })
    .join('');

const describeItems = (
  { categoryId, itemIds }: { categoryId: number; itemIds: string },
  topicNames: Map<number, string>
) => {
  const ids = parseItemIds(itemIds);
  const topic = topicNames.get(categoryId) ?? `topic ${categoryId}`;
  return `${topic}, ${
    ids ? `events ${ids.join(', ') || 'none'}` : 'all events'
  }`;
};

const describeBlock = (
  block: EssayDocumentBlock,
  topicNames: Map<number, string>
): string => {
  switch (block.type) {
    case 'heading':
      return `${'#'.repeat(block.props.level)} ${describeText(block.content)}`;
    case 'paragraph':
      return describeText(block.content);
    case 'bulletListItem':
      return `• ${describeText(block.content)}`;
    case 'numberedListItem':
      return `${block.props.start ?? '#'}. ${describeText(block.content)}`;
    case 'sourceQuote': {
      const { reference, links, isVerse } = block.props;
      const sources = parseLinks(links).map(({ link, note }) =>
        [note, link].filter(Boolean).join(', ')
      );
      return [
        `${isVerse ? 'Verses' : 'Quote'}: ${describeText(block.content)}`,
        reference && `From: ${reference}`,
        ...sources.map((source) => `Source: ${source}`),
      ]
        .filter(Boolean)
        .join('\n');
    }
    case 'timeline':
      return `Timeline: ${describeItems(block.props, topicNames)}`;
    case 'topicList':
      return `List: ${describeItems(block.props, topicNames)}${
        block.props.group ? ', in groups' : ''
      }`;
    case 'essayImage':
      return `Image: ${block.props.alt}, ${block.props.url}, height ${block.props.height}`;
    case 'carousel':
      return [
        `Images, height ${block.props.height}:`,
        ...parseImages(block.props.images).map(
          ({ alt, url }) => `${alt}, ${url}`
        ),
      ].join('\n');
    case 'custom':
      return `Custom: ${block.props.name}`;
  }
};

/** Every block as plain text that shows all of it, to compare two versions */
export const describeDocument = (
  blocks: EssayDocumentBlock[],
  topicNames: Map<number, string>,
  depth = 0
): string[] =>
  blocks.flatMap((block) => [
    '    '.repeat(depth) + describeBlock(block, topicNames),
    ...describeDocument(block.children, topicNames, depth + 1),
  ]);
