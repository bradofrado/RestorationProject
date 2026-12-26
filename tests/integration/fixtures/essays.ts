import { type Prisma } from '@prisma/client';
import { prisma } from '~/server/db';
import { type EssayDocumentBlock } from '~/utils/essay-document/schema';

export const createDocument = (
  text: string,
  link?: string
): EssayDocumentBlock[] => [
  {
    id: 'a',
    type: 'paragraph',
    props: {},
    content: [
      { type: 'text', text, styles: {} },
      ...(link
        ? [{ type: 'footnote' as const, props: { link, note: '' } }]
        : []),
    ],
    children: [],
  },
];

export const seedEssay = ({
  draft = createDocument('Draft'),
  published,
  ...page
}: Partial<Prisma.PageUncheckedCreateInput> & {
  draft?: EssayDocumentBlock[];
  published?: EssayDocumentBlock[];
} = {}) =>
  prisma.page.create({
    data: {
      title: 'Seer stones',
      description: 'About them',
      url: 'seer-stones',
      isPublished: published !== undefined,
      ...page,
      document: { create: { draft, published } },
    },
  });

export const readEssays = () =>
  prisma.page.findMany({
    include: { document: true },
    orderBy: { url: 'asc' },
  });
