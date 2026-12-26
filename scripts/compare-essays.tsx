import { decode } from 'entities';
import { renderToStaticMarkup } from 'react-dom/server';
import { RenderPage } from '~/utils/components/event-page/render-page';
import { getEssay } from '~/utils/essay';
import {
  parseImages,
  parseItemIds,
  parseLinks,
  type EssayDocumentBlock,
  type Inline,
} from '~/utils/essay-document/schema';
import { selectItems } from '~/utils/timeline-items';
import { type ComponentSettings, type EventPage } from '~/utils/types/page';
import { type TimelineCategory } from '~/utils/types/timeline';

/**
 * Compares an essay in the old blocks with its document, as readers see them.
 *
 * The public page cannot show documents until release 3. Until then, this turns
 * the document back into old blocks and renders both with the page that readers
 * get today. That proves the document holds everything the page needs. Release 3
 * must replace `toPage` with its new renderer, to prove that one too.
 */

const encode = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const toMarkup = (content: Inline[]) =>
  content
    .map((item) => {
      if (item.type === 'footnote') return `[${JSON.stringify(item.props)}]`;
      const text = encode(item.text);
      return item.styles.bold ? `<b>${text}</b>` : text;
    })
    .join('');

const toPlain = (content: Inline[]) =>
  content.map((item) => (item.type === 'text' ? item.text : '')).join('');

type OldData = [
  component: ComponentSettings['component'],
  content: string,
  properties?: Record<string, unknown>
];

const toOldData = (block: EssayDocumentBlock): OldData => {
  switch (block.type) {
    case 'heading':
      return ['Header', encode(toPlain(block.content)), block.props];
    case 'paragraph':
      return ['Paragraph', toMarkup(block.content)];
    case 'bulletListItem':
      return ['List', 'custom', { items: [toMarkup(block.content)] }];
    case 'sourceQuote': {
      const { reference, links, isVerse } = block.props;
      return [
        'Quote',
        isVerse ? toMarkup(block.content) : toPlain(block.content),
        { quote: '', reference, links: parseLinks(links), isVerse },
      ];
    }
    case 'timeline':
      return [
        'Timeline',
        String(block.props.categoryId),
        {
          dotColor: '#000',
          timelineItemIds: parseItemIds(block.props.itemIds),
        },
      ];
    case 'topicList':
      return [
        'List',
        String(block.props.categoryId),
        {
          items: [],
          group: block.props.group,
          timelineItemIds: parseItemIds(block.props.itemIds),
        },
      ];
    case 'essayImage':
      return ['Image', block.props.url, block.props];
    case 'carousel':
      return [
        'Carousel',
        'custom',
        {
          height: block.props.height,
          images: parseImages(block.props.images),
        },
      ];
    case 'custom':
      return ['Custom', block.props.name];
  }
};

const toPage = (page: EventPage, blocks: EssayDocumentBlock[]): EventPage => ({
  ...page,
  settings: blocks.map(toOldData).map(([component, content, props], i) => ({
    id: i,
    pageId: page.id,
    component,
    order: i,
    data: {
      content,
      properties: JSON.stringify({
        margin: 0,
        color: '#000',
        ...(component === 'List' && { group: false }),
        ...props,
      }),
    },
  })),
});

/** One line for each piece of text or image, in reading order */
const getLines = (html: string) =>
  html
    .replace(/<style[\s\S]*?<\/style>/g, '')
    .replace(/<img[^>]*>/g, (tag) => {
      const get = (name: string) =>
        new RegExp(` ${name}="([^"]*)"`).exec(tag)?.[1] ?? '';
      return `\n(image ${get('src')} ${get('alt')})\n`;
    })
    .replace(/<\/?(?:a|b|sup|span)\b[^>]*>/g, '')
    .replace(/<[^>]*>/g, '\n')
    .split('\n')
    .map((line) => decode(line).replace(/\s+/g, ' ').trim())
    .filter(Boolean);

const getEvents = (
  settings: ComponentSettings[],
  categories: TimelineCategory[]
) =>
  settings
    .filter(
      ({ component, data }) =>
        component === 'Timeline' ||
        (component === 'List' && data.content !== 'custom')
    )
    .map(({ component, data }) => {
      const { timelineItemIds } = JSON.parse(data.properties || '{}') as {
        timelineItemIds?: number[];
      };
      const category = categories.find(({ id }) => id === Number(data.content));
      const ids = selectItems(category?.items ?? [], timelineItemIds).map(
        ({ id }) => id
      );
      // Tells "every event" apart from a list of all the current ones
      return `${component} of topic ${Number(data.content) || 0}, ${
        timelineItemIds ? 'chosen' : 'all'
      } events: ${ids.join(', ')}`;
    });

const isEmptyList = ({ component, data }: ComponentSettings) =>
  component === 'List' &&
  data.content === 'custom' &&
  !(JSON.parse(data.properties || '{}') as { items?: string[] }).items?.length;

const describe = (page: EventPage, categories: TimelineCategory[]) => {
  const { blocks, contents, footnotes } = getEssay(page, categories);
  return {
    text: getLines(
      renderToStaticMarkup(<RenderPage page={page} categories={categories} />)
    ),
    'header ids': blocks.flatMap(({ headerId }) => headerId ?? []),
    contents: contents.map(({ id, label }) => `${id}: ${label}`),
    footnotes: footnotes.map(({ number, source }) =>
      [number, source.title, source.link, source.note ?? ''].join(' | ')
    ),
    events: getEvents(page.settings, categories),
  };
};

/** Describes every difference. An empty array means that they are the same. */
export const compareEssay = (
  page: EventPage,
  document: EssayDocumentBlock[],
  categories: TimelineCategory[]
): string[] => {
  // A list without items only shows "List is empty", and has nothing to copy
  const settings = page.settings.filter((block) => !isEmptyList(block));
  const before = describe({ ...page, settings }, categories);
  const after = describe(toPage(page, document), categories);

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
