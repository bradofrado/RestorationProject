/**
 * Copies every essay that is not deleted from the old blocks to EssayDocument.
 * It never writes to another table.
 *
 *   DATABASE_URL=... npm run essays:copy              only prints what it would do
 *   DATABASE_URL=... npm run essays:copy -- --write   writes the documents
 *
 * It skips essays that were saved in the new editor. `--reset` overwrites those
 * too. Only use it right before release 3 goes live, while drafts in the new
 * editor are tests. It stops if something was published from the new editor.
 */
import { Prisma, PrismaClient } from '@prisma/client';
import { parseArgs } from 'node:util';
import { prismaToComponent } from '~/server/dao/pageDAO';
import { convertBlocks } from '~/utils/essay-document/convert-blocks';
import {
  type EssayDocumentBlock,
  findBadLinks,
} from '~/utils/essay-document/schema';
import { printDatabase } from './print-database';

const { values: options } = parseArgs({
  options: {
    write: { type: 'boolean', default: false },
    reset: { type: 'boolean', default: false },
  },
});

const prisma = new PrismaClient();

const countBlocks = (blocks: EssayDocumentBlock[]) => {
  const counts = new Map<string, number>();
  const footnotes = blocks
    .flatMap((block) => ('content' in block ? block.content : []))
    .filter(({ type }) => type === 'footnote');
  for (const { type } of [...blocks, ...footnotes]) {
    counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  return Array.from(counts, ([name, count]) => `${count} ${name}`).join(', ');
};

const main = async () => {
  printDatabase();
  const pages = await prisma.page.findMany({
    where: { isDeleted: false },
    orderBy: { url: 'asc' },
    include: {
      settings: {
        where: { isDeleted: false },
        orderBy: [{ order: 'asc' }, { id: 'asc' }],
        include: { data: true },
      },
      document: { select: { revision: true } },
    },
  });

  // Converts everything first, so that a bad block stops it before any write
  const essays = pages.map((page) => {
    try {
      const blocks = convertBlocks(page.settings.map(prismaToComponent));
      return { page, blocks };
    } catch (error) {
      throw new Error(`Cannot convert /essays/${page.url}`, { cause: error });
    }
  });

  // From then on the documents are the real essays, not the old blocks
  if (
    options.reset &&
    (await prisma.essayDocument.count({
      where: { publishedAt: { not: null } },
    }))
  ) {
    throw new Error(
      'An essay was already published from the new editor, so --reset would lose work'
    );
  }

  let copied = 0;
  await prisma.$transaction(
    async (tx) => {
      for (const { page, blocks } of essays) {
        const isEdited = (page.document?.revision ?? 0) > 0;
        const isSkipped = isEdited && !options.reset;
        console.log(
          `${isSkipped ? 'Skip' : isEdited ? 'Reset' : 'Copy'} ${page.url} (${
            page.isPublished ? 'published' : 'draft only'
          }): ${page.settings.length} old blocks to ${
            countBlocks(blocks) || 'an empty document'
          }`
        );
        findBadLinks(blocks).forEach((link) =>
          console.log(
            `  Warning: the new editor cannot save this link: ${link}`
          )
        );
        if (isSkipped) continue;
        copied++;
        if (!options.write) continue;

        const data = {
          draft: blocks,
          published: page.isPublished ? blocks : Prisma.DbNull,
          revision: 0,
        };
        await tx.essayDocument.createMany({
          data: { ...data, pageId: page.id },
          skipDuplicates: true,
        });
        // Checks the revision again, in case someone saved in the meantime
        await tx.essayDocument.updateMany({
          data,
          where: {
            pageId: page.id,
            revision: options.reset ? undefined : 0,
          },
        });
      }
    },
    { timeout: 60_000 }
  );

  const skipped = essays.length - copied;
  console.log(
    `\n${options.write ? 'Copied' : 'Dry run. Would copy'} ${copied} essays${
      skipped ? `, and skipped ${skipped} edited in the new editor` : ''
    }.${options.write ? '' : ' Add --write to write them.'}`
  );
};

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
