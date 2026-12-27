import { type EssayRole, type Prisma } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { type Db, inTransaction } from '~/server/db';
import { ESSAY_ROLES } from '~/utils/essay-access';
import { type Actor } from './actor';
import { ServiceError } from './error';
import { requireEssayAccess } from './essay-access';

const INVITE_DAYS = 14;

interface EssayRequest {
  db: Db;
  actor: Actor;
  pageId: string;
}

/** Only this is stored, so the database cannot be used to open an essay */
const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

/** An invite that can still be accepted */
const isOpen = (now: Date) => ({
  acceptedAt: null,
  revokedAt: null,
  expiresAt: { gt: now },
});

/** In the application log, without emails. The change log is for the text. */
const log = (tx: Prisma.TransactionClient, actor: Actor, message: string) =>
  tx.logging.create({
    data: { date: new Date(), type: 'INFO', userId: actor.userId, message },
  });

/** Makes changes to the people of one essay wait for each other */
const lockEssay = async (tx: Prisma.TransactionClient, pageId: string) => {
  await tx.$queryRaw`SELECT 1 FROM "Page" WHERE "id" = ${pageId} FOR UPDATE`;
  const page = await tx.page.findFirst({
    where: { id: pageId, isDeleted: false },
    select: { id: true },
  });
  if (!page) {
    throw new ServiceError(
      'NOT_FOUND',
      'This essay does not exist or was deleted'
    );
  }
};

export const listEssayPeople = async ({ db, actor, pageId }: EssayRequest) => {
  await requireEssayAccess(db, actor, pageId, 'canManage');
  const members = await db.essayMember.findMany({
    where: { pageId },
    select: {
      role: true,
      user: { select: { id: true, name: true, email: true } },
    },
    orderBy: [{ role: 'asc' }, { user: { name: 'asc' } }, { userId: 'asc' }],
  });
  const invites = await db.essayInvite.findMany({
    where: { pageId, ...isOpen(new Date()) },
    select: { id: true, email: true, role: true, expiresAt: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  return {
    members: members.map(({ role, user }) => ({ ...user, role })),
    invites,
  };
};

/**
 * Gives the token for a link that the owner sends. It cannot be shown again. An
 * older open invite for the same email stops working.
 */
export const createEssayInvite = async ({
  db,
  actor,
  pageId,
  email,
  role,
}: EssayRequest & { email: string; role: EssayRole }) => {
  await requireEssayAccess(db, actor, pageId, 'canManage');
  const token = randomBytes(32).toString('base64url');
  const now = new Date();
  await inTransaction(db, async (tx) => {
    await lockEssay(tx, pageId);
    const address = email.toLowerCase();
    await tx.essayInvite.updateMany({
      where: { pageId, email: address, ...isOpen(now) },
      data: { revokedAt: now },
    });
    const { id } = await tx.essayInvite.create({
      data: {
        pageId,
        email: address,
        role,
        tokenHash: hashToken(token),
        invitedById: actor.userId,
        createdAt: now,
        expiresAt: new Date(now.getTime() + INVITE_DAYS * 24 * 60 * 60 * 1000),
      },
      select: { id: true },
    });
    await log(tx, actor, `InviteToEssay: ${pageId}, invite ${id} as ${role}`);
  });
  return { token };
};

export const revokeEssayInvite = async ({
  db,
  actor,
  pageId,
  inviteId,
}: EssayRequest & { inviteId: string }) => {
  await requireEssayAccess(db, actor, pageId, 'canManage');
  await inTransaction(db, async (tx) => {
    const now = new Date();
    const { count } = await tx.essayInvite.updateMany({
      where: { id: inviteId, pageId, ...isOpen(now) },
      data: { revokedAt: now },
    });
    if (!count) {
      throw new ServiceError(
        'NOT_FOUND',
        'This invite was already used, revoked or has expired'
      );
    }
    await log(tx, actor, `RevokeEssayInvite: ${pageId}, invite ${inviteId}`);
  });
};

/** Owners cannot leave an essay without one. Admins can, and then manage it. */
const checkOtherOwner = async (
  tx: Prisma.TransactionClient,
  actor: Actor,
  pageId: string,
  userId: string
) => {
  if (actor.role === 'admin') return;
  const others = await tx.essayMember.count({
    where: { pageId, role: 'OWNER', userId: { not: userId } },
  });
  if (!others) {
    throw new ServiceError(
      'BAD_REQUEST',
      'An essay needs an owner. Make someone else an owner first'
    );
  }
};

const findMember = async (
  tx: Prisma.TransactionClient,
  pageId: string,
  userId: string
) => {
  const member = await tx.essayMember.findUnique({
    where: { pageId_userId: { pageId, userId } },
  });
  if (!member) {
    throw new ServiceError('NOT_FOUND', 'This person is not in this essay');
  }
  return member;
};

export const changeEssayRole = async ({
  db,
  actor,
  pageId,
  userId,
  role,
}: EssayRequest & { userId: string; role: EssayRole }) => {
  await requireEssayAccess(db, actor, pageId, 'canManage');
  await inTransaction(db, async (tx) => {
    await lockEssay(tx, pageId);
    // Checked again, since another owner can have removed this one meanwhile
    await requireEssayAccess(tx, actor, pageId, 'canManage');
    const member = await findMember(tx, pageId, userId);
    if (member.role === role) return;
    if (member.role === 'OWNER') {
      await checkOtherOwner(tx, actor, pageId, userId);
    }
    await tx.essayMember.update({
      where: { pageId_userId: { pageId, userId } },
      data: { role },
    });
    await log(
      tx,
      actor,
      `ChangeEssayRole: ${pageId}, ${userId} from ${member.role} to ${role}`
    );
  });
};

/** The row is only a permission, so it is really removed. The log keeps it. */
export const removeEssayMember = async ({
  db,
  actor,
  pageId,
  userId,
}: EssayRequest & { userId: string }) => {
  await requireEssayAccess(db, actor, pageId, 'canManage');
  await inTransaction(db, async (tx) => {
    await lockEssay(tx, pageId);
    await requireEssayAccess(tx, actor, pageId, 'canManage');
    const member = await findMember(tx, pageId, userId);
    if (member.role === 'OWNER') {
      await checkOtherOwner(tx, actor, pageId, userId);
    }
    await tx.essayMember.delete({
      where: { pageId_userId: { pageId, userId } },
    });
    await log(
      tx,
      actor,
      `RemoveEssayMember: ${pageId}, ${userId} who was ${member.role}`
    );
  });
};

/** Works once, and only for someone whose verified email was invited */
export const acceptEssayInvite = async ({
  db,
  actor,
  token,
  verifiedEmails,
}: {
  db: Db;
  actor: Actor;
  token: string;
  /** From Clerk, in lower case. The email in our own table proves nothing. */
  verifiedEmails: string[];
}) =>
  inTransaction(db, async (tx) => {
    const invite = await tx.essayInvite.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    if (!invite) {
      throw new ServiceError('NOT_FOUND', 'This invite does not exist');
    }
    if (!verifiedEmails.includes(invite.email)) {
      throw new ServiceError(
        'FORBIDDEN',
        'This invite is for another email. Sign in with the email it was made for'
      );
    }
    const { id, pageId, role } = invite;
    await lockEssay(tx, pageId);

    const now = new Date();
    // Checks and uses it in one step, so that it cannot be used twice
    const { count } = await tx.essayInvite.updateMany({
      where: { id, ...isOpen(now) },
      data: { acceptedAt: now },
    });
    if (!count) {
      throw new ServiceError(
        'BAD_REQUEST',
        'This invite was already used, revoked or has expired. Ask for a new one'
      );
    }

    const key = { pageId, userId: actor.userId };
    const member = await tx.essayMember.findUnique({
      where: { pageId_userId: key },
    });
    if (!member) await tx.essayMember.create({ data: { ...key, role } });
    // Never takes away what someone already may do
    else if (ESSAY_ROLES.indexOf(role) < ESSAY_ROLES.indexOf(member.role)) {
      await tx.essayMember.update({
        where: { pageId_userId: key },
        data: { role },
      });
    }
    await log(tx, actor, `AcceptEssayInvite: ${pageId}, invite ${id}`);
    return { pageId };
  });
