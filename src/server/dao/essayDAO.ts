import { Prisma } from '@prisma/client';
import { TRPCError } from '@trpc/server';
import { isDeepStrictEqual } from 'node:util';
import { type EssayDetails } from '~/utils/essay-document/details';
import {
  essayDocumentSchema,
  essayDraftSchema,
  type EssayDocumentBlock,
} from '~/utils/essay-document/schema';
import { type EventPage } from '~/utils/types/page';
import { type Db } from '../db';
import { findPage } from './pageDAO';

const isSameDocument = (a: unknown, b: unknown) =>
  // Leaves out optional values that are undefined, which JSON cannot store
  isDeepStrictEqual(JSON.parse(JSON.stringify(a)), b);

const createConflict = () =>
  new TRPCError({
    code: 'CONFLICT',
    message: 'This essay was changed somewhere else',
  });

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
    throw createConflict();
  }

  return {
    revision: count ? revision + 1 : saved.revision,
    isChanged: !isSameDocument(document, saved.published),
  };
};

/** Shows the draft to readers, unless someone saved a newer one */
export const publishEssay = ({
  db,
  pageId,
  revision,
}: {
  db: Db;
  pageId: string;
  revision: number;
}) =>
  db.$transaction(async (tx) => {
    const document = await tx.essayDocument.findFirst({
      where: { pageId, page: { isDeleted: false } },
      select: { draft: true, revision: true },
    });
    if (!document) throw new TRPCError({ code: 'NOT_FOUND' });
    if (document.revision !== revision) throw createConflict();

    // A copied essay can have a link that was never checked
    const { error } = essayDraftSchema.safeParse(document.draft);
    if (error) {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: error.issues[0]?.message ?? 'The essay is not valid',
      });
    }

    const { count } = await tx.essayDocument.updateMany({
      // Checked again, since a draft can be saved after it was read above
      where: { pageId, revision },
      data: {
        published: document.draft as Prisma.InputJsonValue,
        publishedAt: new Date(),
      },
    });
    if (!count) throw createConflict();
    return await tx.page.update({
      where: { id: pageId },
      data: { isPublished: true },
      select: { url: true },
    });
  });

export const unpublishEssay = ({ db, pageId }: { db: Db; pageId: string }) =>
  db.page.update({
    where: { id: pageId },
    data: { isPublished: false },
    select: { url: true },
  });

const rejectUsedUrl = (error: unknown): never => {
  const isUsed =
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002';
  throw isUsed
    ? new TRPCError({
        code: 'BAD_REQUEST',
        message: 'Another essay, maybe a deleted one, already has this address',
      })
    : error;
};

/** The page and its empty document are made together, or not at all */
export const createEssay = ({
  db,
  details,
}: {
  db: Db;
  details: EssayDetails;
}) =>
  db.page
    .create({
      data: {
        ...details,
        isPublished: false,
        document: { create: { draft: [] } },
      },
      select: { id: true },
    })
    .catch(rejectUsedUrl);

export const updateEssayDetails = async ({
  db,
  pageId,
  details,
}: {
  db: Db;
  pageId: string;
  details: EssayDetails;
}) => {
  const page = await db.page.findFirst({
    where: { id: pageId, isDeleted: false },
    select: { url: true },
  });
  if (!page) throw new TRPCError({ code: 'NOT_FOUND' });

  await db.page
    .update({ where: { id: pageId }, data: details, select: { id: true } })
    .catch(rejectUsedUrl);
  return { oldUrl: page.url };
};

type PublicEssay = {
  page: Pick<EventPage, 'title' | 'description'>;
  isDraft: boolean;
} & (
  | { blocks: EssayDocumentBlock[]; oldPage?: undefined }
  | { blocks?: undefined; oldPage: EventPage }
);

/**
 * What someone who opens an essay gets to see. Readers only get what was
 * published. Editors get the draft of an essay that is not published, and of
 * any essay when they ask for a preview.
 */
export const findEssay = async ({
  db,
  url,
  isEditor,
  isPreview,
}: {
  db: Db;
  url: string;
  isEditor: boolean;
  isPreview: boolean;
}): Promise<PublicEssay | null> => {
  const isPublished = isEditor ? undefined : true;
  const page = await db.page.findFirst({
    where: { url, isDeleted: false, isPublished },
    select: {
      title: true,
      description: true,
      isPublished: true,
      document: { select: { draft: true, published: true } },
    },
  });
  if (!page) return null;

  const { document, title, description } = page;
  const isDraft = isEditor && (isPreview || !page.isPublished);
  const stored = isDraft ? document?.draft : document?.published;
  if (stored) {
    return {
      page: { title, description },
      isDraft,
      blocks: essayDocumentSchema.parse(stored),
    };
  }

  // Such as an essay made between copying the essays and the switch
  console.warn(`/essays/${url} has no document, so this shows its old blocks`);
  const oldPage = await findPage({ db, input: url, isPublished });
  return oldPage && { page: oldPage, isDraft, oldPage };
};
