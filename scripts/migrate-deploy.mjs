// Applies the Prisma migrations during a deployment. Neon puts an idle database
// to sleep, and Prisma stops waiting after 5 seconds, which can be too short for
// it to wake up. This waits longer, and tries again if it is still unreachable.
import { spawnSync } from 'node:child_process';

const ATTEMPTS = 3;
const CONNECT_TIMEOUT_SECONDS = '30';

const env = { ...process.env };
if (env.DATABASE_URL) {
  const url = new URL(env.DATABASE_URL);
  if (!url.searchParams.has('connect_timeout')) {
    url.searchParams.set('connect_timeout', CONNECT_TIMEOUT_SECONDS);
  }
  env.DATABASE_URL = url.href;
}

for (let attempt = 1; ; attempt++) {
  const { status, stdout, stderr } = spawnSync(
    // The package script that runs this puts it on the PATH
    'prisma',
    ['migrate', 'deploy'],
    { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  );
  process.stdout.write(stdout ?? '');
  process.stderr.write(stderr ?? '');
  if (status === 0) break;

  const isUnreachable = `${stdout}${stderr}`.includes('P1001');
  if (!isUnreachable || attempt === ATTEMPTS) process.exit(status ?? 1);
  console.log(`The database is not reachable yet. Trying again (${attempt}).`);
}
