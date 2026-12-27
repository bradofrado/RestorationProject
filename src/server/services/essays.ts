import { type Prisma } from '@prisma/client';
import { type Entity, parseEntity } from '~/server/change-copies';
import { recordChange } from '~/server/changes';
import { type Db } from '~/server/db';
import { isSameDocument } from '~/server/dao/essayDAO';
import { type EssayDetails } from '~/utils/essay-document/details';
import {
  essayDocumentSchema,
  essayDraftSchema,
  type EssayDocumentBlock,
} from '~/utils/essay-document/schema';
import { type Actor, requireEditor } from './actor';
import { isPrismaError, ServiceError } from './error';
import { requireEssayAccess } from './essay-access';
import { storeDraft } from './essay-drafts';

export const createConflict = () =>
  new ServiceError('CONFLICT', 'This essay was changed somewhere else');
export const createNotFound = () =>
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
 * Saves what someone types on the website, unless someone saved a newer draft
 * than `revision`. This is the only write that is not recorded.
 */
export const saveEssayDraft = async ({
  db,
  actor,
  pageId,
  revision,
  document,
}: DraftRequest) => {
  await requireEssayAccess(db, actor, pageId, 'canEdit');
  const read = () =>
    db.essayDocument.findFirst({
      where: { pageId, page: { isDeleted: false } },
      select: {
        draft: true,
        published: true,
        revision: true,
        blockRevisions: true,
      },
    });
  const current = await read();
  if (!current) throw createNotFound();

  const newRevision =
    current.revision === revision
      ? await storeDraft(db, pageId, document, current)
      : null;
  if (newRevision !== null) {
    return {
      revision: newRevision,
      isChanged: !isSameDocument(document, current.published),
    };
  }

  const newer = await read();
  if (!newer) throw createNotFound();
  // When the reply to a save gets lost, the editor sends the same draft again
  if (!isSameDocument(document, newer.draft)) throw createConflict();
  return {
    revision: newer.revision,
    isChanged: !isSameDocument(document, newer.published),
  };
};

/** Shows the draft to readers, unless someone saved a newer one */
export const publishEssay = async ({
  db,
  actor,
  pageId,
  revision,
}: EssayRequest & { revision: number }) => {
  await requireEssayAccess(db, actor, pageId, 'canManage');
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
  await requireEssayAccess(db, actor, pageId, 'canManage');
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
  await requireEssayAccess(db, actor, pageId, 'canManage');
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

/**
 * The page, its empty document and its owner are made together, or not at all.
 * Whoever makes an essay owns it.
 */
export const createEssay = async ({
  db,
  actor,
  details,
  reason,
}: {
  db: Db;
  actor: Actor;
  details: EssayDetails;
  reason?: string;
}) => {
  requireEditor(actor);
  const options = { db, action: 'essay.create', reason };
  const { result, changeId } = await recordChange(
    actor,
    options,
    async (scope) => {
      const page = await scope.tx.page
        .create({
          data: {
            ...details,
            isPublished: false,
            document: { create: { draft: [] } },
            members: { create: { userId: actor.userId, role: 'OWNER' } },
          },
          select: { id: true },
        })
        .catch(rejectUsedUrl);
      scope.trackNew('essayDetails', page.id);
      return page;
    }
  );
  return { ...result, changeId };
};

export const updateEssayDetails = async ({
  db,
  actor,
  pageId,
  details,
}: EssayRequest & { details: EssayDetails }) => {
  await requireEssayAccess(db, actor, pageId, 'canManage');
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
  await requireEssayAccess(db, actor, pageId, 'canEdit');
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
      const current = await scope.tx.essayDocument.findFirst({
        where: { pageId, page: { isDeleted: false } },
      });
      if (!current) throw createNotFound();
      const draft = essayDocumentSchema.parse(version);
      if (!(await storeDraft(scope.tx, pageId, draft, current))) {
        throw createConflict();
      }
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
