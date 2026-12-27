import { type Prisma } from '@prisma/client';
import { type Db, prisma } from '~/server/db';
import { canEdit } from '~/utils/can-edit';
import { type EssayAccess, getEssayAccess } from '~/utils/essay-access';
import { type User } from '~/utils/types/auth';
import { type Actor, websiteActor } from './actor';
import { ServiceError } from './error';

/** Null when signed out */
export type EssayViewer = Pick<Actor, 'userId' | 'role'> | null;

/** The one place that decides what someone may do with an essay */
export const essayAccess = async (
  db: Db,
  viewer: EssayViewer,
  pageId: string
): Promise<EssayAccess> => {
  if (!viewer) return getEssayAccess(null);
  if (viewer.role === 'admin') return getEssayAccess('ADMIN');
  const member = await db.essayMember.findUnique({
    where: { pageId_userId: { pageId, userId: viewer.userId } },
    select: { role: true },
  });
  return getEssayAccess(member?.role ?? null);
};

const REFUSALS = {
  canRead: 'You do not have access to this essay',
  canEdit: 'You can read this essay, but not change it',
  canManage: 'Only an owner of this essay or an admin can do this',
};

/** Every service that reads a draft or changes an essay calls this first */
export const requireEssayAccess = async (
  db: Db,
  viewer: EssayViewer,
  pageId: string,
  need: keyof typeof REFUSALS
) => {
  const access = await essayAccess(db, viewer, pageId);
  if (!access[need]) {
    // The same for an essay that does not exist, which says nothing about it
    throw new ServiceError(
      'FORBIDDEN',
      REFUSALS[access.canRead ? need : 'canRead']
    );
  }
  return access;
};

/** The essays whose drafts someone can open */
export const whereCanOpen = (viewer: EssayViewer): Prisma.PageWhereInput => {
  if (!viewer) return { id: { in: [] } };
  return viewer.role === 'admin'
    ? {}
    : { members: { some: { userId: viewer.userId } } };
};

/** Those, and what every reader can see */
export const whereCanSee = (viewer: EssayViewer): Prisma.PageWhereInput =>
  viewer?.role === 'admin'
    ? {}
    : { OR: [{ isPublished: true, isDeleted: false }, whereCanOpen(viewer)] };

/** Also of deleted essays, whose history stays */
export const getOpenEssayIds = async (db: Db, viewer: EssayViewer) => {
  const pages = await db.page.findMany({
    where: whereCanOpen(viewer),
    select: { id: true },
  });
  return pages.map(({ id }) => id);
};

/** The people who can upload images, which do not belong to one essay */
export const canEditAnyEssay = async (db: Db, viewer: EssayViewer) => {
  if (!viewer) return false;
  if (viewer.role === 'admin') return true;
  const member = await db.essayMember.findFirst({
    where: {
      userId: viewer.userId,
      role: { in: ['OWNER', 'EDITOR'] },
      page: { isDeleted: false },
    },
    select: { pageId: true },
  });
  return member !== null;
};

/** Editors, and everyone who was invited to an essay */
export const canOpenEditPages = async (user: User) =>
  canEdit(user) ||
  (await getOpenEssayIds(prisma, websiteActor(user))).length > 0;
