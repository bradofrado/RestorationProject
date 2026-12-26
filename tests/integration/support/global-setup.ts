import { PrismaClient } from '@prisma/client';
import { execFileSync } from 'node:child_process';
import { assertTestDatabase } from './database';
import { TEST_DATABASE_URL } from './env';

const isExternal = process.env.INTEGRATION_DB === 'external';
const isKept = process.env.INTEGRATION_KEEP_DB === '1';

const run = (command: string, ...args: string[]) =>
  execFileSync(command, args, {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
  });
const compose = (...args: string[]) =>
  run('docker', 'compose', '-f', 'devops/docker-compose.test.yml', ...args);

/** Starts Postgres and applies the real migrations */
const setup = async () => {
  if (!isExternal) compose('up', '-d', '--wait');

  const db = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
  try {
    await assertTestDatabase(db);
  } finally {
    await db.$disconnect();
  }
  run('npx', 'prisma', 'migrate', 'deploy');

  return () => {
    if (!isExternal && !isKept) compose('down', '-v');
  };
};

export default setup;
