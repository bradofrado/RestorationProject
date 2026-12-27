import { type Prisma } from '@prisma/client';
import { prisma } from '~/server/db';
import { type User, type UserRole } from '~/utils/types/auth';

export const ROLES: UserRole[] = ['user', 'edit', 'admin'];

export const createUser = (role: UserRole): User => ({
  id: `test-${role}`,
  name: `Test ${role}`,
  email: `${role}@example.com`,
  role,
});

/** The Clerk user that `as(role)` signs in with */
export const getClerkId = (role: UserRole) => `clerk-${role}`;

/** One account for each role, which `as(role)` signs in with */
export const seedUsers = () =>
  prisma.user.createMany({
    data: ROLES.map((role) => ({
      ...createUser(role),
      password: '!',
      clerkId: getClerkId(role),
    })),
  });

/** A password hash from the old sign-in. This one is made up. */
export const OLD_PASSWORD = '$argon2id$v=19$m=65536,t=3,p=4$c2FsdA$aGFzaA';

/** An account that nobody has signed in to with Clerk */
export const seedOldUser = (data: Partial<Prisma.UserCreateInput> = {}) =>
  prisma.user.create({
    data: {
      id: 'old',
      name: 'Old account',
      email: 'old@example.com',
      password: OLD_PASSWORD,
      ...data,
    },
  });

export const readUsers = () => prisma.user.findMany({ orderBy: { id: 'asc' } });
