import { auth, currentUser } from '@clerk/nextjs/server';
import { type User } from '~/utils/types/auth';
import {
  type AccountResult,
  type ClerkAccount,
  connectAccount,
  dbToUser,
  getVerifiedEmails,
} from './accounts';
import { prisma } from './db';

type MaybeAccount = AccountResult | { user?: undefined; refusal?: undefined };

/** The account of a Clerk user, who has already been verified */
export const getAccountOf = async (
  clerkId: string,
  loadClerkUser: () => Promise<ClerkAccount | null>
): Promise<MaybeAccount> => {
  // Reads the role every time, so that lowering it works right away
  const user = await prisma.user.findUnique({ where: { clerkId } });
  if (user) return { user: dbToUser(user) };

  // Only asks Clerk the first time that someone signs in
  const clerkUser = await loadClerkUser();
  return clerkUser ? await connectAccount(prisma, clerkUser) : {};
};

/** Who sent this request, or why the person who signed in gets no account */
export const getAccount = async (): Promise<MaybeAccount> => {
  const { userId } = await auth();
  return userId ? await getAccountOf(userId, currentUser) : {};
};

/** The one place that decides who someone is. Null when signed out or refused. */
export const getViewer = async (): Promise<User | null> =>
  (await getAccount()).user ?? null;

/** Asks Clerk, because the email in our own table may never have been verified */
export const getViewerEmails = async (): Promise<string[]> => {
  const clerkUser = await currentUser();
  return clerkUser ? getVerifiedEmails(clerkUser) : [];
};
