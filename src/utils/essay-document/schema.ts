import { z } from 'zod';
import { annotationLinkSchema } from '../components/blocks/annotation/constants';
import { HeaderLevelsSchema } from '../components/base/header';
import { jsonParse } from '../utils';

/**
 * An essay stored as one array of BlockNote blocks. The format is described in
 * docs/essay-editor/README.md. Props that are not listed here, such as the
 * colors that BlockNote gives every block, are left out when parsing.
 */
const textSchema = z.object({
  type: z.literal('text'),
  text: z.string(),
  styles: z.object({
    bold: z.literal(true).optional(),
    italic: z.literal(true).optional(),
  }),
});

export type TextInline = z.infer<typeof textSchema>;

const linkSchema = z.object({
  type: z.literal('link'),
  href: z.string(),
  content: z.array(textSchema),
});

const footnoteSchema = z.object({
  type: z.literal('footnote'),
  props: z.object({ link: z.string(), note: z.string() }),
});

const inlineSchema = z.discriminatedUnion('type', [
  textSchema,
  linkSchema,
  footnoteSchema,
]);
export type Inline = z.infer<typeof inlineSchema>;

/** BlockNote props cannot be arrays, so those are stored as JSON strings */
const linksSchema = jsonParse(z.array(annotationLinkSchema));
const imagesSchema = jsonParse(
  z.array(z.object({ url: z.string(), alt: z.string() }))
);
const itemIdsSchema = z.union([
  z.literal('').transform(() => undefined),
  jsonParse(z.array(z.number())),
]);

export const parseLinks = (links: string) => linksSchema.parse(links);
export const parseImages = (images: string) => imagesSchema.parse(images);
/** Undefined means every event in the topic. An empty array means none. */
export const parseItemIds = (itemIds: string) => itemIdsSchema.parse(itemIds);

/** Checks a JSON string without replacing it with what it contains */
const holds = (schema: z.ZodTypeAny) =>
  z.string().refine((value) => schema.safeParse(value).success, 'Invalid JSON');

const block = <T extends string, P extends z.ZodRawShape>(type: T, props: P) =>
  z.object({ id: z.string(), type: z.literal(type), props: z.object(props) });

const content = { content: z.array(inlineSchema) };

const blockSchema = z.discriminatedUnion('type', [
  block('heading', { level: HeaderLevelsSchema }).extend(content),
  block('paragraph', {}).extend(content),
  block('bulletListItem', {}).extend(content),
  block('numberedListItem', { start: z.number().optional() }).extend(content),
  block('sourceQuote', {
    reference: z.string(),
    links: holds(linksSchema),
    isVerse: z.boolean(),
  }).extend(content),
  block('timeline', { categoryId: z.number(), itemIds: holds(itemIdsSchema) }),
  block('topicList', {
    categoryId: z.number(),
    itemIds: holds(itemIdsSchema),
    group: z.boolean(),
  }),
  block('essayImage', {
    url: z.string(),
    alt: z.string(),
    height: z.number(),
  }),
  block('carousel', { images: holds(imagesSchema), height: z.number() }),
  block('custom', { name: z.string() }),
]);
/** Blocks can be indented under another one, such as a list inside a list */
export type EssayDocumentBlock = z.infer<typeof blockSchema> & {
  children: EssayDocumentBlock[];
};

export const essayDocumentSchema: z.ZodType<
  EssayDocumentBlock[],
  z.ZodTypeDef,
  unknown
> = z.lazy(() =>
  z.array(
    z.intersection(blockSchema, z.object({ children: essayDocumentSchema }))
  )
);

/** Every block in reading order, including the indented ones */
export const flattenBlocks = (
  blocks: EssayDocumentBlock[]
): EssayDocumentBlock[] =>
  blocks.flatMap((block) => [block, ...flattenBlocks(block.children)]);

export const isWebLink = (link: string) => {
  try {
    return /^https?:$/.test(new URL(link).protocol);
  } catch {
    return false;
  }
};

/** The links that readers could open which do not start with http or https */
export const findBadLinks = (blocks: EssayDocumentBlock[]) =>
  flattenBlocks(blocks)
    .flatMap((block) => [
      ...('content' in block ? block.content : []).flatMap((item) =>
        item.type === 'footnote'
          ? item.props.link
          : item.type === 'link'
          ? item.href
          : []
      ),
      ...(block.type === 'sourceQuote'
        ? parseLinks(block.props.links).map(({ link }) => link)
        : []),
    ])
    .filter((link) => !isWebLink(link));

const MAX_DOCUMENT_LENGTH = 1_000_000;

/** What can be saved. Never store a document that did not pass this. */
export const essayDraftSchema = essayDocumentSchema.superRefine(
  (blocks, ctx) => {
    const [link] = findBadLinks(blocks);
    if (link !== undefined) {
      ctx.addIssue({
        code: 'custom',
        message: `The link "${link}" must start with https:// or http://`,
      });
    }
    if (JSON.stringify(blocks).length > MAX_DOCUMENT_LENGTH) {
      ctx.addIssue({
        code: 'custom',
        message: 'The essay is too long to save',
      });
    }
  }
);
