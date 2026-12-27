import { type Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { type Evidence, recordChange } from '~/server/changes';
import { isSameDocument } from '~/server/dao/essayDAO';
import { type Db } from '~/server/db';
import { CUSTOM_COMPONENT_OPTIONS } from '~/utils/components/blocks/custom/custom-names';
import { listBlocks } from '~/utils/essay-document/block-list';
import {
  type BlockChange,
  editBlocks,
  type NewBlock,
} from '~/utils/essay-document/edit-blocks';
import {
  essayDocumentSchema,
  essayDraftSchema,
  type EssayDocumentBlock,
  flattenBlocks,
  isWebLink,
} from '~/utils/essay-document/schema';
import {
  formatBlock,
  FormatError,
  type FormattedBlock,
} from '~/utils/essay-document/text-format';
import { type Actor } from './actor';
import { ServiceError } from './error';
import { requireEssayAccess } from './essay-access';
import { storeDraft } from './essay-drafts';
import { createConflict, createNotFound } from './essays';

type Path = (string | number)[];

const refuse = (message: string, path: Path = []) =>
  new ServiceError('BAD_REQUEST', message, path);

/** The blocks that a list of changes writes, and what each one replaces */
const listWritten = (blocks: EssayDocumentBlock[], changes: BlockChange[]) => {
  const old = new Map(listBlocks(blocks).map(({ block }) => [block.id, block]));
  return changes.flatMap(
    (change, i): { block: NewBlock; old?: FormattedBlock; path: Path }[] => {
      switch (change.op) {
        case 'insert':
          return change.blocks.map((block, j) => ({
            block,
            path: ['changes', i, 'blocks', j],
          }));
        case 'replace': {
          const replaced = old.get(change.id);
          return [
            {
              block: change.block,
              old: replaced && formatBlock(replaced),
              path: ['changes', i, 'block'],
            },
          ];
        }
        default:
          return [];
      }
    }
  );
};
type Written = ReturnType<typeof listWritten>;

const countLinks = (blocks: EssayDocumentBlock[]) => {
  const counts = new Map<string, number>();
  for (const block of flattenBlocks(blocks)) {
    for (const item of 'content' in block ? block.content : []) {
      if (item.type !== 'footnote') continue;
      const { link } = item.props;
      counts.set(link, (counts.get(link) ?? 0) + 1);
    }
  }
  return counts;
};

/**
 * Claude can invent a citation, so a new footnote needs the passage that
 * supports it. One that only moved to another block, or got another note, is
 * not new.
 */
const checkQuotes = (
  before: EssayDocumentBlock[],
  after: EssayDocumentBlock[],
  written: Written
): Evidence['quotes'] => {
  const footnotes = written.flatMap(({ block, path }) =>
    (block.footnotes ?? []).map((footnote, i) => ({
      ...footnote,
      quote: footnote.quote?.trim(),
      path: [...path, 'footnotes', i],
    }))
  );
  const old = countLinks(before);
  for (const [link, count] of countLinks(after)) {
    const added = count - (old.get(link) ?? 0);
    const ofLink = footnotes.filter((x) => x.link === link);
    if (ofLink.filter(({ quote }) => quote).length >= added) continue;
    throw refuse(
      `The new footnote with the link "${link}" needs a quote: the passage, copied exactly, that supports the text`,
      ofLink.find(({ quote }) => !quote)?.path
    );
  }
  return footnotes.flatMap(({ link, quote }) =>
    quote ? [{ link, quote }] : []
  );
};

/** Pictures can also be files of this site */
const isImageAddress = (url: string) =>
  isWebLink(url) || /^\/(?![/\\])/.test(url);

/** Checks what a block refers to. What it already had may stay as it was. */
const checkSettings = async (
  tx: Prisma.TransactionClient,
  written: Written
) => {
  for (const { block, old, path } of written) {
    switch (block.type) {
      case 'timeline':
      case 'topicList': {
        const { topicId, eventIds } = block;
        const had = old && 'topicId' in old ? old : undefined;
        const topic = await tx.timelineCategory.findFirst({
          where: { id: topicId, isDeleted: false },
          select: {
            items: { where: { isDeleted: false }, select: { id: true } },
          },
        });
        if (!topic && had?.topicId !== topicId) {
          throw refuse(`There is no topic ${topicId}`, [...path, 'topicId']);
        }
        if (eventIds === 'all') break;
        const known = new Set(topic?.items.map(({ id }) => id));
        if (had?.topicId === topicId && had.eventIds !== 'all') {
          had.eventIds.forEach((id) => known.add(id));
        }
        const wrong = eventIds.find((id) => !known.has(id));
        if (wrong !== undefined) {
          throw refuse(`There is no event ${wrong} in topic ${topicId}`, [
            ...path,
            'eventIds',
          ]);
        }
        break;
      }
      case 'essayImage':
      case 'carousel': {
        const list = (x?: FormattedBlock) =>
          x?.type === 'carousel'
            ? x.images.map(({ url }) => url)
            : x?.type === 'essayImage'
            ? [x.url]
            : [];
        const wrong = list(block).find(
          (url) => !isImageAddress(url) && !list(old).includes(url)
        );
        if (wrong !== undefined) {
          throw refuse(
            `The image "${wrong}" must start with https:// or http://`,
            path
          );
        }
        break;
      }
      case 'custom': {
        const isKnown = CUSTOM_COMPONENT_OPTIONS.some((x) => x === block.name);
        const isOld = old?.type === 'custom' && old.name === block.name;
        if (!isKnown && !isOld) {
          throw refuse(
            `There is no custom block "${
              block.name
            }", only ${CUSTOM_COMPONENT_OPTIONS.map((x) => `"${x}"`).join(
              ', '
            )}`,
            [...path, 'name']
          );
        }
      }
    }
  }
};

const runChanges = (blocks: EssayDocumentBlock[], changes: BlockChange[]) => {
  try {
    return editBlocks(blocks, changes, randomUUID);
  } catch (error) {
    throw error instanceof FormatError
      ? refuse(error.message, error.path)
      : error;
  }
};

/**
 * Applies a list of changes to a draft as one recorded change, unless someone
 * saved a newer draft than `revision`. Readers see nothing of it until someone
 * publishes the essay on the website.
 */
export const editEssayDraft = async ({
  db,
  actor,
  pageId,
  revision,
  changes,
  reason,
}: {
  db: Db;
  actor: Actor;
  pageId: string;
  revision: number;
  changes: BlockChange[];
  reason?: string;
}) => {
  await requireEssayAccess(db, actor, pageId, 'canEdit');
  const options = { db, action: 'essay.edit', reason };
  const { result, changeId } = await recordChange(
    actor,
    options,
    async (scope) => {
      const { tx } = scope;
      await scope.track('essayDraft', pageId);
      const current = await tx.essayDocument.findFirst({
        where: { pageId, page: { isDeleted: false } },
      });
      if (!current) throw createNotFound();
      if (current.revision !== revision) throw createConflict();

      const before = essayDocumentSchema.parse(current.draft);
      const written = listWritten(before, changes);
      const { blocks, insertedIds } = runChanges(before, changes);
      await checkSettings(tx, written);
      const quotes = checkQuotes(before, blocks, written);
      const { error } = essayDraftSchema.safeParse(blocks);
      if (error) {
        throw refuse(error.issues[0]?.message ?? 'The essay is not valid');
      }

      // A new revision would make every open editor load the same text again
      if (isSameDocument(blocks, current.draft)) {
        return { revision, insertedIds };
      }
      const newRevision = await storeDraft(tx, pageId, blocks, current);
      if (newRevision === null) throw createConflict();
      if (quotes.length) scope.addEvidence('essayDraft', pageId, { quotes });
      return { revision: newRevision, insertedIds };
    }
  );
  return { ...result, changeId };
};
