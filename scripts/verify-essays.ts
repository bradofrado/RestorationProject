/**
 * Checks that every essay that is not deleted reads the same from its document
 * as from the old blocks. It only reads. Run it after copy-essays.ts --write.
 *
 *   DATABASE_URL=... npm run essays:verify
 */
import { PrismaClient } from '@prisma/client';
import { getCategories } from '~/server/dao/categoriesDAO';
import { getPages } from '~/server/dao/pageDAO';
import { essayDocumentSchema } from '~/utils/essay-document/schema';
import { compareEssay } from './compare-essays';
import { printDatabase } from './print-database';

const prisma = new PrismaClient();

const main = async () => {
  printDatabase();
  // Loads the old essays the same way as the public site
  const [pages, categories, documents] = await Promise.all([
    getPages({ db: prisma }),
    getCategories(prisma),
    prisma.essayDocument.findMany(),
  ]);

  let failed = 0;
  for (const page of pages) {
    const row = documents.find(({ pageId }) => pageId === page.id);
    const problems: string[] = [];
    const compare = (name: string, document: unknown) => {
      try {
        problems.push(
          ...compareEssay(
            page,
            essayDocumentSchema.parse(document),
            categories
          ).map((difference) => `${name} ${difference}`)
        );
      } catch (error) {
        problems.push(`${name} could not be compared: ${String(error)}`);
      }
    };

    if (!row) {
      problems.push('has no document');
    } else {
      compare('draft', row.draft);
      if (page.isPublished) compare('published', row.published);
      else if (row.published)
        problems.push('is not published, but its copy is');
    }

    if (problems.length) failed++;
    console.log(`${problems.length ? 'DIFFERENT' : 'Same'} ${page.url}`);
    problems.forEach((problem) => console.log(`  ${problem}`));
  }

  console.log(`\n${pages.length} essays checked, ${failed} with differences.`);
  if (failed) process.exitCode = 1;
};

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
