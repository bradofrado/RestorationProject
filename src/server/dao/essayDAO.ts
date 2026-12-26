import { TRPCError } from '@trpc/server';
import { isDeepStrictEqual } from 'node:util';
import {
  essayDocumentSchema,
  type EssayDocumentBlock,
} from '~/utils/essay-document/schema';
import { type Db } from '../db';

const isSameDocument = (a: unknown, b: unknown) =>
  // Leaves out optional values that are undefined, which JSON cannot store
  isDeepStrictEqual(JSON.parse(JSON.stringify(a)), b);

/** Null when the essay was never copied to the new table */
export const getEssayDraft = async ({
  db,
  pageId,
}: {
  db: Db;
  pageId: string;
}) => {
  const document = await db.essayDocument.findFirst({
    where: { pageId, page: { isDeleted: false } },
    include: { page: true },
  });
  if (!document) return null;

  const { page, draft, published, revision } = document;
  return {
    page: {
      id: page.id,
      title: page.title,
      description: page.description,
      url: page.url,
      isPublished: page.isPublished,
    },
    draft: essayDocumentSchema.parse(draft),
    revision,
    isChanged: !isSameDocument(draft, published),
  };
};

/** Saves a draft, unless someone saved a newer one than `revision` */
export const saveEssayDraft = async ({
  db,
  pageId,
  revision,
  document,
}: {
  db: Db;
  pageId: string;
  revision: number;
  document: EssayDocumentBlock[];
}) => {
  const { count } = await db.essayDocument.updateMany({
    where: { pageId, revision, page: { isDeleted: false } },
    data: { draft: document, revision: { increment: 1 } },
  });

  const saved = await db.essayDocument.findFirst({
    where: { pageId, page: { isDeleted: false } },
    select: { draft: true, published: true, revision: true },
  });
  if (!saved) throw new TRPCError({ code: 'NOT_FOUND' });

  // When the reply to a save gets lost, the editor sends the same draft again
  if (count === 0 && !isSameDocument(document, saved.draft)) {
    throw new TRPCError({
      code: 'CONFLICT',
      message: 'This essay was changed somewhere else',
    });
  }

  return {
    revision: count ? revision + 1 : saved.revision,
    isChanged: !isSameDocument(document, saved.published),
  };
};
