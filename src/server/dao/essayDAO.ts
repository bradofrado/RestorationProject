import { isDeepStrictEqual } from 'node:util';
import {
  essayDocumentSchema,
  type EssayDocumentBlock,
} from '~/utils/essay-document/schema';
import { getBlocksChangedSince } from '~/utils/essay-document/block-revisions';
import { getAuthorName } from '~/utils/change-author';
import { getEssayAccess } from '~/utils/essay-access';
import { type EventPage } from '~/utils/types/page';
import { type Db } from '../db';
import {
  essayAccess,
  type EssayViewer,
  requireEssayAccess,
  whereCanOpen,
} from '../services/essay-access';
import { findPage } from './pageDAO';

export const isSameDocument = (a: unknown, b: unknown) =>
  // Leaves out optional values that are undefined, which JSON cannot store
  isDeepStrictEqual(JSON.parse(JSON.stringify(a)), b);

interface DraftRequest {
  db: Db;
  viewer: EssayViewer;
  pageId: string;
}

/** The essays that someone can open, and what they may do with each */
export const listEssays = async (db: Db, viewer: EssayViewer) => {
  const pages = await db.page.findMany({
    where: { isDeleted: false, AND: whereCanOpen(viewer) },
    select: {
      id: true,
      title: true,
      description: true,
      url: true,
      isPublished: true,
      members: {
        where: { userId: viewer?.userId ?? '' },
        select: { role: true },
      },
    },
    orderBy: [{ title: 'asc' }, { id: 'asc' }],
  });
  return pages.map(({ members, ...page }) => ({
    ...page,
    role: getEssayAccess(
      viewer?.role === 'admin' ? 'ADMIN' : members[0]?.role ?? null
    ).role,
  }));
};

/** Null when the essay was never copied to the new table */
export const getEssayDraft = async ({ db, viewer, pageId }: DraftRequest) => {
  const access = await requireEssayAccess(db, viewer, pageId, 'canRead');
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
    access,
  };
};

/** For an editor that is open: whether someone else saved a newer draft */
export const checkEssayRevision = async ({
  db,
  viewer,
  pageId,
  revision,
}: DraftRequest & { revision: number }) => {
  await requireEssayAccess(db, viewer, pageId, 'canRead');
  const where = { pageId, page: { isDeleted: false } };
  const current = await db.essayDocument.findFirst({
    where,
    select: { revision: true },
  });
  if (!current || current.revision === revision) return { isNewer: false };

  // Typing is not recorded, so only a change that is still there has a name
  const [document, entry] = await Promise.all([
    db.essayDocument.findFirst({ where, select: { draft: true } }),
    db.changeEntry.findFirst({
      where: {
        entityType: 'essayDraft',
        entityId: pageId,
        change: { status: 'APPLIED' },
      },
      orderBy: { change: { createdAt: 'desc' } },
      select: {
        after: true,
        change: { select: { authorName: true, via: true, clientName: true } },
      },
    }),
  ]);
  const after = entry?.after as { draft?: unknown } | undefined;
  const isRecorded =
    !!entry && isDeepStrictEqual(after?.draft, document?.draft);
  return {
    isNewer: true,
    updatedBy: isRecorded ? getAuthorName(entry.change) : undefined,
  };
};

/** What is different now from the draft that had the revision `since` */
export const getChangedBlocks = async ({
  db,
  viewer,
  pageId,
  since,
}: DraftRequest & { since: number }) => {
  await requireEssayAccess(db, viewer, pageId, 'canRead');
  const { draft, revision, blockRevisions } =
    await db.essayDocument.findFirstOrThrow({
      where: { pageId, page: { isDeleted: false } },
    });
  const blocks = essayDocumentSchema.parse(draft);
  return {
    revision,
    blocks,
    changed: getBlocksChangedSince({
      blocks,
      stored: blockRevisions,
      revision,
      since,
    }),
  };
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
 * published. People with access get the draft of an essay that is not
 * published, and of any of their essays when they ask for a preview.
 */
export const findEssay = async ({
  db,
  url,
  viewer,
  isPreview,
}: {
  db: Db;
  url: string;
  viewer: EssayViewer;
  isPreview: boolean;
}): Promise<PublicEssay | null> => {
  const page = await db.page.findFirst({
    where: { url, isDeleted: false },
    select: {
      id: true,
      title: true,
      description: true,
      isPublished: true,
      document: { select: { draft: true, published: true } },
    },
  });
  if (!page) return null;
  const isDraft =
    (isPreview || !page.isPublished) &&
    (await essayAccess(db, viewer, page.id)).canRead;
  if (!isDraft && !page.isPublished) return null;

  const { document, title, description } = page;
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
  const oldPage = await findPage({
    db,
    input: url,
    isPublished: isDraft ? undefined : true,
  });
  return oldPage && { page: oldPage, isDraft, oldPage };
};
