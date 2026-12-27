import { type Db, inTransaction } from '~/server/db';
import { type UserRole } from '~/utils/types/auth';
import { type Actor, requireAdmin } from './actor';
import { ServiceError } from './error';

const PAGE_SIZE = 50;

/** Admins and editors first. Searches names and emails. */
export const searchPeople = async ({
  db,
  actor,
  search,
}: {
  db: Db;
  actor: Actor;
  search: string;
}) => {
  requireAdmin(actor);
  const contains = { contains: search, mode: 'insensitive' as const };
  const people = await db.user.findMany({
    where: search ? { OR: [{ name: contains }, { email: contains }] } : {},
    select: { id: true, name: true, email: true, role: true },
    // The names of the roles happen to be in this order
    orderBy: [{ role: 'asc' }, { name: 'asc' }, { id: 'asc' }],
    take: PAGE_SIZE + 1,
  });
  return {
    people: people.slice(0, PAGE_SIZE),
    hasMore: people.length > PAGE_SIZE,
  };
};

/** Saves the new role and its log entry together, or not at all */
export const changeRole = ({
  db,
  actor,
  userId,
  role,
}: {
  db: Db;
  actor: Actor;
  userId: string;
  role: UserRole;
}) => {
  requireAdmin(actor);
  if (userId === actor.userId && role !== 'admin') {
    throw new ServiceError(
      'BAD_REQUEST',
      'You cannot remove your own admin role'
    );
  }
  return inTransaction(db, async (tx) => {
    const person = await tx.user.findUnique({ where: { id: userId } });
    if (!person) {
      throw new ServiceError('NOT_FOUND', 'This person does not exist');
    }
    if (person.role === role) return;

    await tx.user.update({ where: { id: userId }, data: { role } });
    await tx.logging.create({
      data: {
        date: new Date(),
        type: 'INFO',
        userId: actor.userId,
        message: `ChangeRole: ${userId} from ${person.role} to ${role}`,
      },
    });
  });
};
