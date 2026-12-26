import { type Prisma } from '@prisma/client';
import { type Entity, parseEntity } from '~/server/change-copies';
import { recordChange } from '~/server/changes';
import { type Db } from '~/server/db';
import { isSameDocument } from '~/server/dao/essayDAO';
import { type EssayDetails } from '~/utils/essay-document/details';
import {
  essayDraftSchema,
  type EssayDocumentBlock,
} from '~/utils/essay-document/schema';
import { type Actor, requireEditor } from './actor';
import { isPrismaError, ServiceError } from './error';

const createConflict = () =>
  new ServiceError('CONFLICT', 'This essay was changed somewhere else');
const createNotFound = () =>
  new ServiceError('NOT_FOUND', 'This essay does not exist or was deleted');

interface EssayRequest {
  db: Db;
  actor: Actor;
  pageId: string;
}

type DraftRequest = EssayRequest & {
  revision: number;
  document: EssayDocumentBlock[];
};

/**
 * Saves a draft, unless someone saved a newer one than `revision`. The website
 * saves while someone types, which is the only write that is not recorded.
 */
export const saveEssayDraft = async (request: DraftRequest) => {
  const { db, actor, pageId } = request;
  requireEditor(actor);
  if (actor.via === 'WEBSITE') return await writeDraft(db, request);

  const options = { db, action: 'essay.edit' };
  const { result } = await recordChange(actor, options, async (scope) => {
    await scope.track('essayDraft', pageId);
    return await writeDraft(scope.tx, request);
  });
  return result;
};

const writeDraft = async (
  db: Db,
  { pageId, revision, document }: Omit<DraftRequest, 'db' | 'actor'>
) => {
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
  const options = { db, action: 'essay.publish' };
  const { result } = await recordChange(actor, options, async (scope) => {
    const { tx } = scope;
    await scope.track('essayPublished', pageId);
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
  return result;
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
  const options = { db, action: 'essay.unpublish' };
  const { result } = await recordChange(actor, options, async (scope) => {
    await scope.track('essayPublished', pageId);
    return await updatePage({
      db: scope.tx,
      pageId,
      data: { isPublished: false },
    });
  });
  return result;
};

export const deleteEssay = async ({ db, actor, pageId }: EssayRequest) => {
  requireEditor(actor);
  const options = { db, action: 'essay.delete' };
  const { result } = await recordChange(actor, options, async (scope) => {
    await scope.track('essayDetails', pageId);
    return await updatePage({
      db: scope.tx,
      pageId,
      data: { isDeleted: true },
    });
  });
  return result;
};

export const rejectUsedUrl = (error: unknown): never => {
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
  const options = { db, action: 'essay.create' };
  const { result } = await recordChange(actor, options, async (scope) => {
    const page = await scope.tx.page
      .create({
        data: {
          ...details,
          isPublished: false,
          document: { create: { draft: [] } },
        },
        select: { id: true },
      })
      .catch(rejectUsedUrl);
    scope.trackNew('essayDetails', page.id);
    return page;
  });
  return result;
};

export const updateEssayDetails = async ({
  db,
  actor,
  pageId,
  details,
}: EssayRequest & { details: EssayDetails }) => {
  requireEditor(actor);
  const options = { db, action: 'essay.details' };
  const { result } = await recordChange(actor, options, async (scope) => {
    const { tx } = scope;
    await scope.track('essayDetails', pageId);
    const page = await tx.page.findFirst({
      where: { id: pageId, isDeleted: false },
      select: { url: true },
    });
    if (!page) throw createNotFound();

    await tx.page
      .update({ where: { id: pageId }, data: details, select: { id: true } })
      .catch(rejectUsedUrl);
    return { oldUrl: page.url };
  });
  return result;
};

/**
 * Puts the text from before or after a recorded change in the draft. Readers
 * see it once someone publishes it, which checks its links.
 */
export const restoreEssayVersion = async ({
  db,
  actor,
  entryId,
  side,
}: {
  db: Db;
  actor: Actor;
  entryId: string;
  side: 'before' | 'after';
}) => {
  requireEditor(actor);
  const entry = await db.changeEntry.findFirst({
    where: { id: entryId, change: { status: 'APPLIED' } },
  });
  const version = entry && getText(parseEntity(entry), side);
  if (!entry?.entityId || !version) {
    throw new ServiceError(
      'NOT_FOUND',
      'This version of an essay does not exist'
    );
  }

  const pageId = entry.entityId;
  await recordChange(
    actor,
    {
      db,
      action: 'essay.restore',
      summarize: (summary) =>
        summary.replace(/^edited the draft/, 'restored an earlier version'),
    },
    async (scope) => {
      await scope.track('essayDraft', pageId);
      const { count } = await scope.tx.essayDocument.updateMany({
        where: { pageId, page: { isDeleted: false } },
        // The new revision keeps an editor that is open from saving over it
        data: { draft: version, revision: { increment: 1 } },
      });
      if (!count) throw createNotFound();
    }
  );
  return { pageId };
};

const getText = (entity: Entity, side: 'before' | 'after') => {
  switch (entity.type) {
    case 'essayDraft':
      return entity[side]?.draft;
    case 'essayPublished':
      return entity[side]?.published;
  }
};
