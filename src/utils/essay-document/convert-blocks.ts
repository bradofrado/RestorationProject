import { decode } from 'entities';
import { parseInlineAnnotation } from '../components/blocks/annotation/inline-annotations';
import { type ComponentSettings } from '../types/page';
import {
  essayDocumentSchema,
  type EssayDocumentBlock,
  type Inline,
} from './schema';

export type OldBlock = Pick<ComponentSettings, 'id' | 'component'> & {
  data: ComponentSettings['data'] | null;
};

/** The settings of every old block type. The document schema checks them. */
interface OldSettings {
  level?: unknown;
  reference?: string | null;
  links?: (string | { link: string; note?: string })[];
  isVerse?: boolean;
  timelineItemIds?: number[];
  items?: string[];
  group?: boolean;
  alt?: string;
  height?: number | string;
  images?: unknown[];
}

/**
 * Only undoes "&amp;", which some links have several times over ("&amp;amp;").
 * Full decoding turns "&section=" into "§ion=".
 */
export const fixLink = (link: string) => link.replace(/&(?:amp;)+/g, '&');

const parseCitation = (raw: string): Inline | null => {
  // The same check that readers see, so other words in brackets stay as text
  const citation = parseInlineAnnotation(raw);
  if (!citation) return null;

  // Reading a citation can decode its link too far, so prefer the stored one
  const stored = parseInlineAnnotation(raw.replaceAll('&quot;', '"'));
  return {
    type: 'footnote',
    props: {
      link: fixLink((stored ?? citation).link),
      note: decode(citation.note ?? ''),
    },
  };
};

/** Browsers show a line break in the old text as a space. New ones are real. */
const fixSpaces = (text: string) => text.replace(/[\t\r\n]+/g, ' ');

const toText = (text: string): Inline[] =>
  text ? [{ type: 'text', text: fixSpaces(text), styles: {} }] : [];

/** Text that can have bold words and citations */
export const toInline = (text: string): Inline[] => {
  const out: Inline[] = [];
  let bold = false;
  for (const part of text.split(/(<\/?b>|\[[^\[\]]*\])/)) {
    if (!part) continue;
    if (part === '<b>' || part === '</b>') {
      bold = part === '<b>';
      continue;
    }
    const citation = part.startsWith('[')
      ? parseCitation(part.slice(1, -1))
      : null;
    if (citation) {
      out.push(citation);
      continue;
    }
    const last = out[out.length - 1];
    const value = fixSpaces(decode(part));
    if (last?.type === 'text' && !!last.styles.bold === bold) {
      last.text += value;
    } else {
      out.push({
        type: 'text',
        text: value,
        styles: bold ? { bold: true } : {},
      });
    }
  }
  return out;
};

const convertBlock = ({ id, component, data }: OldBlock): unknown[] => {
  const c = data?.content ?? '';
  const p = JSON.parse(data?.properties || '{}') as OldSettings;
  const make = (
    type: EssayDocumentBlock['type'],
    props: Record<string, unknown>,
    content?: Inline[],
    suffix = ''
  ) => ({
    id: `old-${id}${suffix}`,
    type,
    props,
    ...(content && { content }),
    children: [],
  });
  const itemIds = p.timelineItemIds ? JSON.stringify(p.timelineItemIds) : '';

  switch (component) {
    case 'Header':
      // Readers see brackets and tags in a header as they were typed
      return [make('heading', { level: p.level ?? 2 }, toText(decode(c)))];
    case 'Paragraph':
      return [make('paragraph', {}, toInline(c))];
    case 'Quote':
      return [
        make(
          'sourceQuote',
          {
            reference: p.reference ?? '',
            links: JSON.stringify(
              (p.links ?? []).map((x) =>
                typeof x === 'string' ? { link: x } : x
              )
            ),
            isVerse: p.isVerse ?? false,
          },
          // Only verses can have citations. Other quotes are shown as typed.
          p.isVerse ? toInline(c) : toText(c)
        ),
      ];
    case 'Timeline':
      return [make('timeline', { categoryId: Number(c) || 0, itemIds })];
    case 'List':
      return c === 'custom'
        ? (p.items ?? []).map((x, i) =>
            make('bulletListItem', {}, toInline(x), `-${i}`)
          )
        : [
            make('topicList', {
              categoryId: Number(c) || 0,
              itemIds,
              group: p.group ?? false,
            }),
          ];
    case 'Image':
      return [
        make('essayImage', {
          url: c === 'custom' ? '' : c,
          // The text that readers get when the image has no settings
          alt: p.alt ?? (data?.properties ? '' : 'Image'),
          height: Number(p.height ?? 200),
        }),
      ];
    case 'Carousel':
      return [
        make('carousel', {
          images: JSON.stringify(p.images ?? []),
          height: Number(p.height ?? 200),
        }),
      ];
    case 'Custom':
      return [make('custom', { name: c })];
    case 'Footnotes':
      return [];
    default:
      throw new Error(`Unknown block type ${String(component)}`);
  }
};

/**
 * Converts the old blocks of one page to a BlockNote document. Pass them without
 * the deleted ones, sorted by order then id. Footnotes blocks are dropped,
 * because that section is always added when an essay is shown.
 */
export const convertBlocks = (blocks: OldBlock[]): EssayDocumentBlock[] =>
  blocks.flatMap((block) => {
    try {
      return essayDocumentSchema.parse(convertBlock(block));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`Block ${block.id} (${block.component}): ${reason}`);
    }
  });
