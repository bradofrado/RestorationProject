import { type User as UserDB } from '@prisma/client';
import { type User, userRoleSchema } from '~/utils/types/auth';
import { type Db } from './db';

/** The parts of a Clerk user that decide which account it gets */
export interface ClerkAccount {
  id: string;
  externalId: string | null;
  fullName: string | null;
  /** Clerk also ends the sessions of someone who is banned */
  banned: boolean;
  primaryEmailAddressId: string | null;
  emailAddresses: {
    id: string;
    emailAddress: string;
    verification: { status: string } | null;
  }[];
}

export type AccountResult =
  | { user: User; refusal?: undefined }
  /** Why this person gets no account. Safe to show to them. */
  | { user?: undefined; refusal: string };

export const REFUSALS = {
  privileged:
    'This email belongs to an editor or admin account. Contact the site owner to connect it to your sign-in.',
  linked:
    'This email belongs to an account with another sign-in. Contact the site owner to connect it.',
  banned: 'This account was blocked. Contact the site owner.',
  unverified:
    'Your email is not verified. Verify it, or contact the site owner.',
};

/** Clerk never reads this column, and no password has this hash */
const NO_PASSWORD = '!';

export const dbToUser = ({ id, name, email, image, role }: UserDB): User => ({
  id,
  name,
  email,
  image,
  role: userRoleSchema.parse(role),
});

/** In lower case */
export const getVerifiedEmails = (account: ClerkAccount) =>
  account.emailAddresses
    .filter(({ verification }) => verification?.status === 'verified')
    // The primary address comes first
    .sort(
      (a, b) =>
        Number(b.id === account.primaryEmailAddressId) -
        Number(a.id === account.primaryEmailAddressId)
    )
    .map(({ emailAddress }) => emailAddress.toLowerCase());

const findByEmails = async (db: Db, emails: string[]) => {
  const users = await db.user.findMany({
    where: {
      OR: emails.map((email) => ({
        email: { equals: email, mode: 'insensitive' as const },
      })),
    },
  });
  // Prisma compares with ILIKE, where the _ in an email matches any character
  return emails.flatMap((email) =>
    users.filter((user) => user.email.toLowerCase() === email)
  );
};

/** Only links an account that nobody has linked since it was read */
const link = async (db: Db, user: UserDB, clerkId: string) => {
  const { count } = await db.user.updateMany({
    where: { id: user.id, clerkId: null, role: user.role },
    data: { clerkId },
  });
  return count > 0;
};

/** Null means that something changed, so look again */
const tryToConnect = async (
  db: Db,
  account: ClerkAccount
): Promise<AccountResult | null> => {
  const connected = await db.user.findUnique({
    where: { clerkId: account.id },
  });
  if (connected) return { user: dbToUser(connected) };

  // Only the import script can set this, so it is safe for every role
  if (account.externalId) {
    const imported = await db.user.findUnique({
      where: { id: account.externalId },
    });
    if (imported && !imported.clerkId) {
      return (await link(db, imported, account.id))
        ? { user: dbToUser(imported) }
        : null;
    }
  }

  const emails = getVerifiedEmails(account);
  const [email] = emails;
  if (!email) return { refusal: REFUSALS.unverified };

  const matches = await findByEmails(db, emails);
  // Another request connected this person since the first check
  if (matches.some(({ clerkId }) => clerkId === account.id)) return null;
  // The old site never verified emails, so the address proves nothing here
  if (matches.some(({ role }) => role !== 'user')) {
    return { refusal: REFUSALS.privileged };
  }
  const unlinked = matches.find(({ clerkId }) => !clerkId);
  if (unlinked) {
    return (await link(db, unlinked, account.id))
      ? { user: dbToUser(unlinked) }
      : null;
  }
  if (matches.length) return { refusal: REFUSALS.linked };

  // Skips when another request was faster. Either way, the next try finds it.
  await db.user.createMany({
    data: {
      clerkId: account.id,
      email,
      name: account.fullName || email.replace(/@.*/, ''),
      password: NO_PASSWORD,
    },
    skipDuplicates: true,
  });
  return null;
};

/** Finds, links or creates the account of someone who signed in with Clerk */
export const connectAccount = async (
  db: Db,
  account: ClerkAccount
): Promise<AccountResult> => {
  // A page and its header ask at the same time, and only one of them can win
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = await tryToConnect(db, account);
    if (result) return result;
  }
  throw new Error('Could not connect an account, because it kept changing');
};
