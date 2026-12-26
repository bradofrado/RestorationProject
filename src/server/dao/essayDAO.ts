import { isDeepStrictEqual } from 'node:util';
import {
  essayDocumentSchema,
  type EssayDocumentBlock,
} from '~/utils/essay-document/schema';
import { type EventPage } from '~/utils/types/page';
import { type Db } from '../db';
import { findPage } from './pageDAO';

export const isSameDocument = (a: unknown, b: unknown) =>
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
