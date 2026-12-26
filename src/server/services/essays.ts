import { Prisma } from '@prisma/client';
import { type Db, inTransaction } from '~/server/db';
import { isSameDocument } from '~/server/dao/essayDAO';
import { type EssayDetails } from '~/utils/essay-document/details';
import {
  essayDraftSchema,
  type EssayDocumentBlock,
} from '~/utils/essay-document/schema';
import { type Actor, requireEditor } from './actor';
import { ServiceError } from './error';

const createConflict = () =>
  new ServiceError('CONFLICT', 'This essay was changed somewhere else');
const createNotFound = () =>
  new ServiceError('NOT_FOUND', 'This essay does not exist or was deleted');

interface EssayRequest {
  db: Db;
  actor: Actor;
  pageId: string;
}

/** Saves a draft, unless someone saved a newer one than `revision` */
export const saveEssayDraft = async ({
  db,
  actor,
  pageId,
  revision,
  document,
}: EssayRequest & { revision: number; document: EssayDocumentBlock[] }) => {
  requireEditor(actor);
  const { count } = await db.essayDocument.updateMany({
    where: { pageId, revision, page: { isDeleted: false } },
    data: { draft: document, revision: { increment: 1 } },
  });

  const saved = await db.essayDocument.findFirst({
    where: { pageId, page: { isDeleted: false } },
    select: { draft: true, published: true, revision: true },
  });
  if (!saved) throw createNotFound();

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
export const publishEssay = async ({
  db,
  actor,
  pageId,
  revision,
}: EssayRequest & { revision: number }) => {
  requireEditor(actor);
  return await inTransaction(db, async (tx) => {
    const document = await tx.essayDocument.findFirst({
      where: { pageId, page: { isDeleted: false } },
      select: { draft: true, revision: true },
    });
    if (!document) throw createNotFound();
    if (document.revision !== revision) throw createConflict();

    // A copied essay can have a link that was never checked
    const { error } = essayDraftSchema.safeParse(document.draft);
    if (error) {
      throw new ServiceError(
        'BAD_REQUEST',
        error.issues[0]?.message ?? 'The essay is not valid'
      );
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
};

const updatePage = ({
  db,
  pageId,
  data,
}: {
  db: Db;
  pageId: string;
  data: Prisma.PageUpdateInput;
}) =>
  db.page
    .update({ where: { id: pageId }, data, select: { url: true } })
    .catch((error: unknown) => {
      throw isPrismaError(error, 'P2025') ? createNotFound() : error;
    });

export const unpublishEssay = async ({ db, actor, pageId }: EssayRequest) => {
  requireEditor(actor);
  return await updatePage({ db, pageId, data: { isPublished: false } });
};

export const deleteEssay = async ({ db, actor, pageId }: EssayRequest) => {
  requireEditor(actor);
  return await updatePage({ db, pageId, data: { isDeleted: true } });
};

const isPrismaError = (error: unknown, code: string) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;

const rejectUsedUrl = (error: unknown): never => {
  throw isPrismaError(error, 'P2002')
    ? new ServiceError(
        'BAD_REQUEST',
        'Another essay, maybe a deleted one, already has this address'
      )
    : error;
};

/** The page and its empty document are made together, or not at all */
export const createEssay = async ({
  db,
  actor,
  details,
}: {
  db: Db;
  actor: Actor;
  details: EssayDetails;
}) => {
  requireEditor(actor);
  return await db.page
    .create({
      data: {
        ...details,
        isPublished: false,
        document: { create: { draft: [] } },
      },
      select: { id: true },
    })
    .catch(rejectUsedUrl);
};

export const updateEssayDetails = async ({
  db,
  actor,
  pageId,
  details,
}: EssayRequest & { details: EssayDetails }) => {
  requireEditor(actor);
  const page = await db.page.findFirst({
    where: { id: pageId, isDeleted: false },
    select: { url: true },
  });
  if (!page) throw createNotFound();

  await db.page
    .update({ where: { id: pageId }, data: details, select: { id: true } })
    .catch(rejectUsedUrl);
  return { oldUrl: page.url };
};
