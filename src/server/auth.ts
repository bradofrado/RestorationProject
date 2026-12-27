import { auth, currentUser } from '@clerk/nextjs/server';
import { type User } from '~/utils/types/auth';
import { type AccountResult, connectAccount, dbToUser } from './accounts';
import { prisma } from './db';

/** Who sent this request, or why the person who signed in gets no account */
export const getAccount = async (): Promise<
  AccountResult | { user?: undefined; refusal?: undefined }
> => {
  const { userId } = await auth();
  if (!userId) return {};

  // Reads the role every time, so that lowering it works right away
  const user = await prisma.user.findUnique({ where: { clerkId: userId } });
  if (user) return { user: dbToUser(user) };

  // Only asks Clerk the first time that someone signs in
  const clerkUser = await currentUser();
  return clerkUser ? await connectAccount(prisma, clerkUser) : {};
};

/** The one place that decides who someone is. Null when signed out or refused. */
export const getViewer = async (): Promise<User | null> =>
  (await getAccount()).user ?? null;
