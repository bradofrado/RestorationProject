import { z } from 'zod';
import { annotationLinkSchema } from '../components/blocks/annotation/constants';
import { HeaderLevelsSchema } from '../components/base/header';
import { jsonParse } from '../utils';

/**
 * An essay stored as one array of BlockNote blocks. This covers what the old
 * blocks convert to. See docs/essay-editor/README.md for the format.
 */
const textSchema = z
  .object({
    type: z.literal('text'),
    text: z.string(),
    styles: z.object({ bold: z.literal(true).optional() }).strict(),
  })
  .strict();

const footnoteSchema = z
  .object({
    type: z.literal('footnote'),
    props: z.object({ link: z.string(), note: z.string() }).strict(),
  })
  .strict();

const inlineSchema = z.discriminatedUnion('type', [textSchema, footnoteSchema]);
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
  z
    .object({
      id: z.string(),
      type: z.literal(type),
      props: z.object(props).strict(),
      children: z.array(z.never()),
    })
    .strict();

const content = { content: z.array(inlineSchema) };

const blockSchema = z.discriminatedUnion('type', [
  block('heading', { level: HeaderLevelsSchema }).extend(content),
  block('paragraph', {}).extend(content),
  block('bulletListItem', {}).extend(content),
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
export type EssayDocumentBlock = z.infer<typeof blockSchema>;

export const essayDocumentSchema = z.array(blockSchema);
