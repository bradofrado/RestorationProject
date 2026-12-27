import { type Db, inTransaction } from '~/server/db';
import { type FeedbackFilter, type FeedbackKind } from '~/utils/types/feedback';
import { type Actor, requireAdmin } from './actor';
import { ServiceError } from './error';

export const MAX_DAILY_FEEDBACK = 20;
const DAY = 24 * 60 * 60 * 1000;
const PAGE_SIZE = 30;

interface FeedbackInput {
  kind: FeedbackKind;
  goal: string;
  detail: string;
  toolsTried?: string[];
  blocked: boolean;
  fromUser?: boolean;
}

/**
 * Saves what an assistant reports about the tools. Everyone with an account may
 * send it. It does not change the site's content, so it is not in the history.
 */
export const sendFeedback = ({
  db,
  actor: { userId, clientName },
  feedback,
}: {
  db: Db;
  actor: Actor;
  feedback: FeedbackInput;
}) =>
  inTransaction(db, async (tx) => {
    // Waits for the person's other calls, so that all of them count
    await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
    const count = await tx.feedback.count({
      where: { userId, createdAt: { gt: new Date(Date.now() - DAY) } },
    });
    if (count >= MAX_DAILY_FEEDBACK) {
      throw new ServiceError(
        'CONFLICT',
        `One person can send feedback ${MAX_DAILY_FEEDBACK} times in 24 hours, so this was not sent. Try again tomorrow`
      );
    }
    await tx.feedback.create({ data: { ...feedback, userId, clientName } });
  });

/** Newest first. The texts come from strangers: show them only as plain text. */
export const getFeedback = async ({
  db,
  actor,
  filter: { kind },
  cursor,
}: {
  db: Db;
  actor: Actor;
  filter: FeedbackFilter;
  cursor?: string;
}) => {
  requireAdmin(actor);
  const feedback = await db.feedback.findMany({
    where: { kind },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: PAGE_SIZE + 1,
    ...(cursor && { cursor: { id: cursor }, skip: 1 }),
    select: {
      id: true,
      kind: true,
      goal: true,
      detail: true,
      toolsTried: true,
      blocked: true,
      fromUser: true,
      clientName: true,
      createdAt: true,
      user: { select: { name: true } },
    },
  });
  const shown = feedback.slice(0, PAGE_SIZE);
  return {
    feedback: shown.map(({ user, ...item }) => ({
      ...item,
      senderName: user?.name ?? null,
    })),
    nextCursor:
      feedback.length > PAGE_SIZE ? shown[shown.length - 1]?.id : undefined,
  };
};
