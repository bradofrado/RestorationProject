/**
 * Reference converter from the old essay blocks to a BlockNote document.
 * Pass the blocks of one page without the deleted ones, sorted by order then id.
 * Timeline items are not touched. Footnotes blocks are dropped, because the
 * footnotes section is always added when an essay is shown.
 */
import { decode } from 'entities';
export type Old = {
  id: number;
  component: string;
  order: number;
  data: { content: string; properties: string | null } | null;
};
export type Inline =
  | { type: 'text'; text: string; styles: { bold?: true } }
  | { type: 'footnote'; props: { link: string; note: string } };
export type NewBlock = {
  id: string;
  type: string;
  props: Record<string, string | number | boolean>;
  content?: Inline[];
  children: [];
};

/** Only undoes "&amp;". Full decoding turns "&section=" into "§ion=". */
const fixLink = (link: string) => link.replaceAll('&amp;', '&');
const isUrl = (s: string) =>
  /^\s*(https?:\/\/|[\w-]+(\.[\w-]+)+\/)\S*\s*$/.test(s);
const parseCitation = (raw: string) => {
  for (const text of [raw, decode(raw)]) {
    try {
      const { link, note } = JSON.parse(text);
      if (typeof link === 'string')
        return { link: fixLink(link), note: decode(note ?? '') };
    } catch {}
  }
  return isUrl(raw) ? { link: fixLink(raw.trim()), note: '' } : null;
};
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
      out.push({ type: 'footnote', props: citation });
      continue;
    }
    const last = out[out.length - 1];
    const value = decode(part);
    if (last?.type === 'text' && !!last.styles.bold === bold)
      last.text += value;
    else
      out.push({
        type: 'text',
        text: value,
        styles: bold ? { bold: true } : {},
      });
  }
  return out;
};
export const toBlocks = (old: Old): NewBlock[] => {
  const c = old.data?.content ?? '';
  const p = JSON.parse(old.data?.properties || '{}');
  const make = (
    type: string,
    props: NewBlock['props'],
    content?: Inline[],
    suffix = ''
  ): NewBlock => ({
    id: `old-${old.id}${suffix}`,
    type,
    props,
    ...(content && { content }),
    children: [],
  });
  const itemIds = p.timelineItemIds ? JSON.stringify(p.timelineItemIds) : '';
  switch (old.component) {
    case 'Header':
      return [make('heading', { level: p.level ?? 2 }, toInline(c))];
    case 'Paragraph':
      return [make('paragraph', {}, toInline(c))];
    case 'Quote':
      return [
        make(
          'sourceQuote',
          {
            reference: p.reference ?? '',
            links: JSON.stringify(p.links ?? []),
            isVerse: p.isVerse ?? false,
          },
          toInline(c)
        ),
      ];
    case 'Timeline':
      return [make('timeline', { categoryId: Number(c) || 0, itemIds })];
    case 'List':
      return c === 'custom'
        ? (p.items ?? []).map((x: string, i: number) =>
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
          alt: p.alt ?? '',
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
      throw new Error(`Unknown block type ${old.component}`);
  }
};
