import { type Prisma } from '@prisma/client';
import { type Db } from '~/server/db';
import { updateBlockRevisions } from '~/utils/essay-document/block-revisions';
import {
  type EssayDocumentBlock,
  essayDocumentSchema,
} from '~/utils/essay-document/schema';

/**
 * Replaces a draft, whoever does it. The new revision keeps an editor that is
 * open from saving over it. Gives that revision, or null when someone else saved
 * at the same moment or the essay was deleted.
 */
export const storeDraft = async (
  db: Db,
  pageId: string,
  draft: EssayDocumentBlock[],
  current: { draft: unknown; revision: number; blockRevisions: unknown }
) => {
  const { revision } = current;
  const { count } = await db.essayDocument.updateMany({
    where: { pageId, revision, page: { isDeleted: false } },
    data: {
      draft,
      revision: { increment: 1 },
      blockRevisions: updateBlockRevisions({
        before: essayDocumentSchema.parse(current.draft),
        after: draft,
        stored: current.blockRevisions,
        revision,
      }) as unknown as Prisma.InputJsonObject,
    },
  });
  return count ? revision + 1 : null;
};
