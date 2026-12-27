import { type Db } from '~/server/db';
import { type Actor, requireEditor } from './actor';
import { ServiceError } from './error';

/** Takes back a suggestion of this person that nobody has reviewed yet */
export const withdrawSuggestion = async ({
  db,
  actor,
  changeId,
}: {
  db: Db;
  actor: Actor;
  changeId: string;
}) => {
  requireEditor(actor);
  // Checks and changes it in one step, so that it cannot be approved between
  const { count } = await db.change.updateMany({
    where: { id: changeId, authorId: actor.userId, status: 'PENDING' },
    data: { status: 'WITHDRAWN', closedAt: new Date() },
  });
  if (!count) {
    throw new ServiceError(
      'NOT_FOUND',
      'This person has no suggestion with this id that is waiting for review'
    );
  }
};
