/**
 * Checks that every stored essay stays the same when Claude reads its blocks and
 * writes them back. It only reads.
 *
 *   DATABASE_URL=... pnpm essays:verify-text
 */
import { PrismaClient } from '@prisma/client';
import { isDeepStrictEqual } from 'node:util';
import { listBlocks } from '~/utils/essay-document/block-list';
import { essayDocumentSchema } from '~/utils/essay-document/schema';
import { formatBlock, parseBlock } from '~/utils/essay-document/text-format';
import { printDatabase } from './print-database';

const prisma = new PrismaClient();

const findProblems = (document: unknown) =>
  listBlocks(essayDocumentSchema.parse(document)).flatMap(({ block }) => {
    const { id, children: _, ...before } = block;
    try {
      return isDeepStrictEqual(parseBlock(formatBlock(block)), before)
        ? []
        : [`block ${id} (${block.type}) is different`];
    } catch (error) {
      return [`block ${id} (${block.type}): ${String(error)}`];
    }
  });

const main = async () => {
  printDatabase();
  const essays = await prisma.essayDocument.findMany({
    include: { page: { select: { url: true } } },
    orderBy: { page: { url: 'asc' } },
  });
  let failed = 0;
  for (const { page, draft, published } of essays) {
    const problems = [
      ...findProblems(draft).map((problem) => `draft: ${problem}`),
      ...findProblems(published ?? []).map((x) => `published: ${x}`),
    ];
    if (problems.length) failed++;
    console.log(`${problems.length ? 'DIFFERENT' : 'Same'} ${page.url}`);
    problems.forEach((problem) => console.log(`  ${problem}`));
  }
  console.log(`\n${essays.length} essays checked, ${failed} with differences.`);
  if (failed) process.exitCode = 1;
};

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
