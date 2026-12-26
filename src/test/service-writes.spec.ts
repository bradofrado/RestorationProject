/** @jest-environment node */
import fs from 'fs';
import path from 'path';

/** Everything that an event, topic or essay is stored in */
const MODELS = [
  'timelineItem',
  'timelineCategory',
  'page',
  'essayDocument',
  'componentSettings',
  'editableData',
];

const METHODS = [
  '(create|update)(Many(AndReturn)?)?',
  'upsert',
  'delete(Many)?',
];

const WRITE = new RegExp(
  `\\b(${MODELS.join('|')})\\s*[?!]?\\.\\s*(${METHODS.join('|')})\\s*\\(` +
    // SQL can write to any table
    `|\\$executeRaw\\w*|\\$queryRawUnsafe`,
  'g'
);
const findWrites = (code: string) => code.match(WRITE) ?? [];

const ALLOWED = [
  'src/server/services',
  // Runs by hand, and only fills documents of essays that were never edited
  'scripts/copy-essays.ts',
];

const listFiles = (folder: string): string[] =>
  fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const file = path.posix.join(folder, entry.name);
    return entry.isDirectory() ? listFiles(file) : file;
  });

it('only the services write to events, topics and essays', () => {
  const files = ['src', 'scripts']
    .flatMap(listFiles)
    .filter((file) => /\.(m?[jt]sx?)$/.test(file))
    .filter((file) => !file.startsWith('src/test/'));
  expect(files).toContain('src/server/api/routers/timeline.ts');

  const writes = files
    .filter((file) => !ALLOWED.some((allowed) => file.startsWith(allowed)))
    .flatMap((file) =>
      findWrites(fs.readFileSync(file, 'utf8')).map((x) => `${file}: ${x}`)
    );
  // Move these to src/server/services, where they are checked and recorded
  expect(writes).toEqual([]);
});

it.each([
  'ctx.prisma.page.update({ where: { id } })',
  'await db.timelineItem.createMany({ data })',
  'db.timelineCategory\n  .upsert({})',
  'tx.essayDocument.deleteMany()',
  'prisma.$executeRaw`UPDATE "Page" SET "title" = 1`',
])('finds the write in %s', (code) => {
  expect(findWrites(code)).toHaveLength(1);
});

it.each([
  'db.page.findMany()',
  'client.page.updateEssayDetails.mutate({})',
  'api.timeline.createTimeline.useMutation()',
  'db.change.create({})',
])('allows %s', (code) => {
  expect(findWrites(code)).toEqual([]);
});
