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

/** Owned by `test-edit`, as after the migration, unless `ownerIds` says otherwise */
export const seedEssay = ({
  draft = createDocument('Draft'),
  published,
  ownerIds = ['test-edit'],
  ...page
}: Partial<Prisma.PageUncheckedCreateInput> & {
  draft?: EssayDocumentBlock[];
  published?: EssayDocumentBlock[];
  ownerIds?: string[];
} = {}) =>
  prisma.page.create({
    data: {
      title: 'Seer stones',
      description: 'About them',
      url: 'seer-stones',
      isPublished: published !== undefined,
      ...page,
      document: { create: { draft, published } },
      members: {
        create: ownerIds.map((userId) => ({ userId, role: 'OWNER' as const })),
      },
    },
  });

/** Who may do what, to show that nothing changed */
export const readAccess = async () => ({
  members: await prisma.essayMember.findMany({
    orderBy: [{ pageId: 'asc' }, { userId: 'asc' }],
  }),
  invites: await prisma.essayInvite.findMany({ orderBy: { id: 'asc' } }),
});

export const readEssays = () =>
  prisma.page.findMany({
    include: { document: true },
    orderBy: { url: 'asc' },
  });
