import { isClerkAPIResponseError } from '@clerk/backend/errors';
import { type ClerkClient } from '@clerk/backend';
import { type PrismaClient, type User } from '@prisma/client';

/** How many ids or emails Clerk accepts in one search */
const BATCH_SIZE = 100;
const MAX_TRIES = 5;

export type ImportClerk = {
  users: Pick<ClerkClient['users'], 'getUserList' | 'createUser'>;
};

interface ImportOptions {
  db: Pick<PrismaClient, 'user'>;
  clerk: ImportClerk;
  /** Without this, nothing changes */
  write: boolean;
  /** Asks the owner about one editor or admin account */
  confirm: (user: User) => Promise<boolean>;
  log: (line: string) => void;
}

type Plan =
  | { type: 'create'; user: User; hasher: 'argon2i' | 'argon2id' }
  | { type: 'skip'; user: User; reason: string }
  | { type: 'problem'; user: User; reason: string };

export const isPrivileged = ({ role }: User) => role !== 'user';

/** Emails are private, so only accounts that need a decision show theirs */
const describe = (user: User) =>
  isPrivileged(user)
    ? `${user.id}, ${user.name} <${user.email}>, ${user.role}`
    : user.id;

const getHasher = (hash: string) =>
  /^\$(argon2id?)\$/.exec(hash)?.[1] as 'argon2i' | 'argon2id' | undefined;

const planImport = async (users: User[], clerk: ImportClerk) => {
  const externalIds = new Set<string>();
  const clerkEmails = new Set<string>();
  for (let i = 0; i < users.length; i += BATCH_SIZE) {
    const batch = users.slice(i, i + BATCH_SIZE);
    const [byId, byEmail] = await Promise.all([
      clerk.users.getUserList({
        externalId: batch.map(({ id }) => id),
        limit: BATCH_SIZE,
      }),
      clerk.users.getUserList({
        emailAddress: batch.map(({ email }) => email.toLowerCase()),
        limit: BATCH_SIZE,
      }),
    ]);
    byId.data.forEach((x) => x.externalId && externalIds.add(x.externalId));
    byEmail.data
      .flatMap((x) => x.emailAddresses)
      .forEach((x) => clerkEmails.add(x.emailAddress.toLowerCase()));
  }

  const emailCounts = new Map<string, number>();
  for (const { email } of users) {
    const key = email.toLowerCase();
    emailCounts.set(key, (emailCounts.get(key) ?? 0) + 1);
  }

  return users.map((user): Plan => {
    const email = user.email.toLowerCase();
    if (user.clerkId || externalIds.has(user.id)) {
      return { type: 'skip', user, reason: 'already in Clerk' };
    }
    if ((emailCounts.get(email) ?? 0) > 1) {
      const reason = 'another account has the same email in other capitals';
      return { type: 'problem', user, reason };
    }
    if (clerkEmails.has(email)) {
      return isPrivileged(user)
        ? {
            type: 'problem',
            user,
            reason:
              'someone already signed up in Clerk with this email. Check who, and delete that Clerk user before importing this account',
          }
        : {
            type: 'skip',
            user,
            reason:
              'signed up in Clerk already, and is linked once the email is verified',
          };
    }
    const hasher = getHasher(user.password);
    return hasher
      ? { type: 'create', user, hasher }
      : { type: 'problem', user, reason: 'Clerk cannot read this password' };
  });
};

const wait = (seconds: number) =>
  new Promise((resolve) => setTimeout(resolve, seconds * 1000));

/** Waits when Clerk says that there were too many requests */
const createClerkUser = async (
  clerk: ImportClerk,
  { id, email, password }: User,
  passwordHasher: 'argon2i' | 'argon2id'
) => {
  for (let attempt = 1; ; attempt++) {
    try {
      // Leaves out the name, which some instances refuse. The site has its own.
      return await clerk.users.createUser({
        externalId: id,
        emailAddress: [email],
        // The old site never verified emails, and Clerk trusts them otherwise
        emailAddressIdentificationStatus: ['reserved'],
        passwordDigest: password,
        passwordHasher,
      });
    } catch (error) {
      const isLimited = isClerkAPIResponseError(error) && error.status === 429;
      if (!isLimited || attempt === MAX_TRIES) throw error;
      await wait(error.retryAfter ?? 10);
    }
  }
};

const describeClerkError = (error: unknown) =>
  isClerkAPIResponseError(error)
    ? error.errors.map((x) => x.longMessage ?? x.message).join(' ')
    : error instanceof Error
    ? error.message
    : 'unknown error';

/**
 * Creates a Clerk user for each account, with the same password. `externalId`
 * is how `connectAccount` finds the account when the person signs in.
 */
export const importAccounts = async ({
  db,
  clerk,
  write,
  confirm,
  log,
}: ImportOptions) => {
  const users = await db.user.findMany({ orderBy: { id: 'asc' } });
  const counts = { created: 0, skipped: 0, problems: 0 };
  const skip = (user: User, reason: string) => {
    counts.skipped++;
    log(`Skip ${describe(user)}: ${reason}`);
  };
  const report = (user: User, reason: string) => {
    counts.problems++;
    log(`PROBLEM ${describe(user)}: ${reason}`);
  };

  const privileged = users.filter(isPrivileged);
  log(`Editor and admin accounts (${privileged.length}):`);
  privileged.forEach((user) => log(`  ${describe(user)}`));
  log('');

  for (const plan of await planImport(users, clerk)) {
    const { user } = plan;
    if (plan.type === 'skip') {
      skip(user, plan.reason);
    } else if (plan.type === 'problem') {
      report(user, plan.reason);
    } else if (!write) {
      counts.created++;
      log(`Would create ${describe(user)}`);
    } else if (isPrivileged(user) && !(await confirm(user))) {
      skip(user, 'not confirmed');
    } else {
      try {
        await createClerkUser(clerk, user, plan.hasher);
        counts.created++;
        log(`Created ${describe(user)}`);
      } catch (error) {
        report(user, describeClerkError(error));
      }
    }
  }
  return counts;
};
