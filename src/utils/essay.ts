import { decode } from 'entities';
import { z } from 'zod';
import { annotationLinkSchema } from './components/blocks/annotation/constants';
import {
  annotationKey,
  findInlineAnnotations,
} from './components/blocks/annotation/inline-annotations';
import { FOOTNOTES_ID } from './footnotes-id';
import { getSource, type Source } from './sources';
import { groupBySubcategory, selectItems } from './timeline-items';
import { type Annotation } from './types/annotation';
import { type ComponentSettings, type EventPage } from './types/page';
import { type TimelineCategory } from './types/timeline';

export interface Footnote {
  number: number;
  /** Matches the note with the places in the text that cite it */
  key: string;
  source: Source;
}

export interface EssayBlock extends ComponentSettings {
  /** Set on headers, so that "In this essay" can link to them */
  headerId?: string;
}

export interface Essay {
  blocks: EssayBlock[];
  contents: { id: string; label: string }[];
  footnotes: Footnote[];
}

/** The parts of the blocks' settings that decide what an essay contains */
const settingsSchema = z.object({
  level: z.number().optional().catch(undefined),
  title: z.string().optional().catch(undefined),
  links: z.array(annotationLinkSchema).optional().catch(undefined),
  isVerse: z.boolean().optional().catch(undefined),
  group: z.boolean().optional().catch(undefined),
  items: z.array(z.string()).optional().catch(undefined),
  timelineItemIds: z.array(z.number()).optional().catch(undefined),
});

const parseSettings = (
  block: ComponentSettings
): z.output<typeof settingsSchema> => {
  try {
    const json: unknown = JSON.parse(block.data?.properties || '{}');
    return settingsSchema.parse(json);
  } catch {
    return {};
  }
};

const getContent = (block: ComponentSettings) => block.data?.content ?? '';

const getHeaderLevel = (block: ComponentSettings) =>
  parseSettings(block).level ?? 2;

export const comparable = (text: string) =>
  decode(text)
    .replace(/<[^>]*>/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}[\]]/gu, '');

/** Leaves out the blocks that repeat the title and description of the page */
const withoutIntroduction = ({
  title,
  description,
  settings,
}: EventPage): ComponentSettings[] => {
  const [first, ...rest] = settings;
  if (
    first?.component !== 'Header' ||
    (getHeaderLevel(first) !== 1 &&
      comparable(getContent(first)) !== comparable(title))
  ) {
    return settings;
  }

  const next = rest[0];
  return next?.component === 'Paragraph' &&
    comparable(getContent(next)) === comparable(description)
    ? rest.slice(1)
    : rest;
};

const getCitations = (
  block: ComponentSettings,
  categories: TimelineCategory[]
): Annotation[] => {
  const content = getContent(block);
  const settings = parseSettings(block);
  const category = categories.find(({ id }) => id === Number(content));
  const items = selectItems(category?.items ?? [], settings.timelineItemIds);

  switch (block.component) {
    case 'Paragraph':
      return findInlineAnnotations(content);
    case 'Quote':
      return [
        ...(settings.isVerse ? findInlineAnnotations(content) : []),
        ...(settings.links ?? []),
      ];
    case 'Timeline':
      return items.filter(({ date }) => date).flatMap(({ links }) => links);
    case 'List':
      if (content === 'custom') {
        return (settings.items ?? []).flatMap(findInlineAnnotations);
      }
      return (
        settings.group
          ? groupBySubcategory(items).flatMap(({ items }) => items)
          : items
      ).flatMap(({ links }) => links);
    default:
      return [];
  }
};

/** Numbers the citations in reading order, reusing the number of a repeat */
export const getFootnotes = (citations: Annotation[]): Footnote[] => {
  const unique = new Map<string, Annotation>();
  for (const citation of citations) {
    const key = annotationKey(citation);
    if (!unique.has(key)) unique.set(key, citation);
  }

  return Array.from(unique, ([key, citation], i) => ({
    number: i + 1,
    key,
    source: getSource(citation),
  }));
};

export const createIds = () => {
  const used = new Set([FOOTNOTES_ID]);
  return (text: string) => {
    const slug =
      decode(text)
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '-')
        .replace(/^-|-$/g, '') || 'section';
    // These are the ids of the footnotes and the places that cite them
    const base = /^(note|ref)-\d+$/.test(slug) ? `section-${slug}` : slug;

    let id = base;
    for (let i = 2; used.has(id); i++) id = `${base}-${i}`;
    used.add(id);
    return id;
  };
};

const createFootnotesBlock = (pageId: string): EssayBlock => ({
  id: 0,
  pageId,
  component: 'Footnotes',
  data: { content: '', properties: null },
  order: 0,
});

/** Works out everything about an essay that depends on more than one block */
export const getEssay = (
  page: EventPage,
  categories: TimelineCategory[]
): Essay => {
  const body = withoutIntroduction(page);
  const footnotes = getFootnotes(
    body.flatMap((block) => getCitations(block, categories))
  );

  const isFootnotes = (block: ComponentSettings) =>
    block.component === 'Footnotes';
  const footnotesBlock =
    body.find(isFootnotes) ?? createFootnotesBlock(page.id);

  // Exactly one footnotes section, and only when there is something to list
  const blocks: ComponentSettings[] = body.filter(
    (block) =>
      !isFootnotes(block) || (footnotes.length > 0 && block === footnotesBlock)
  );
  if (footnotes.length > 0 && !blocks.includes(footnotesBlock)) {
    blocks.push(footnotesBlock);
  }

  const createId = createIds();
  const contents: Essay['contents'] = [];
  const essayBlocks = blocks.map((block): EssayBlock => {
    if (isFootnotes(block)) {
      contents.push({
        id: FOOTNOTES_ID,
        label: parseSettings(block).title || 'Footnotes',
      });
    }
    if (block.component !== 'Header') return block;

    const label = decode(getContent(block));
    const headerId = createId(label);
    if (getHeaderLevel(block) <= 2) contents.push({ id: headerId, label });
    return { ...block, headerId };
  });

  return { blocks: essayBlocks, contents, footnotes };
};
