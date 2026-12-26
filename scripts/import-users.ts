/**
 * Creates a Clerk user for every account, so that people keep their password,
 * id and role. It never writes to the database, and skips accounts that are
 * already in Clerk, so it can run again.
 *
 *   pnpm users:import           only prints what it would do
 *   pnpm users:import --write   creates the users, and asks about each editor
 *                               and admin account first
 *
 * It needs DATABASE_URL and CLERK_SECRET_KEY, which come from .env, or from
 * .env.prod with `pnpm withenv-prod pnpm users:import`. Try it on a Clerk
 * development instance first, which allows 100 users.
 */
import { createClerkClient } from '@clerk/backend';
import { PrismaClient } from '@prisma/client';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { importAccounts } from './import-accounts';
import { printDatabase } from './print-database';

const { values: options } = parseArgs({
  options: { write: { type: 'boolean', default: false } },
});

const prisma = new PrismaClient();

const ask = async (question: string) => {
  const terminal = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  try {
    return (await terminal.question(question)).trim().toLowerCase() === 'y';
  } finally {
    terminal.close();
  }
};

const main = async () => {
  printDatabase();
  // Creating a Prisma client has already loaded .env
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) throw new Error('CLERK_SECRET_KEY is not set');
  if (options.write && !process.stdin.isTTY) {
    throw new Error('--write asks questions, so run it in a terminal');
  }
  console.log(
    `Clerk: ${
      secretKey.startsWith('sk_live_') ? 'PRODUCTION' : 'development'
    } instance\n`
  );

  const { created, skipped, problems } = await importAccounts({
    db: prisma,
    clerk: createClerkClient({ secretKey }),
    write: options.write,
    confirm: ({ name, email, role }) =>
      ask(`Import ${name} <${email}> with the role ${role}? [y/N] `),
    log: console.log,
  });

  console.log(
    `\n${
      options.write ? 'Created' : 'Dry run. Would create'
    } ${created} users, skipped ${skipped}, and found ${problems} problems.${
      options.write ? '' : ' Add --write to create them.'
    }`
  );
  if (problems) process.exitCode = 1;
};

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
