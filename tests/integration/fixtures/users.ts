import { prisma } from '~/server/db';
import { type User, type UserRole } from '~/utils/types/auth';

const ROLES: UserRole[] = ['user', 'edit', 'admin'];

export const createUser = (role: UserRole): User => ({
  id: `test-${role}`,
  name: `Test ${role}`,
  email: `${role}@example.com`,
  role,
});

/** One account for each role, which `as(role)` signs in with */
export const seedUsers = () =>
  prisma.user.createMany({
    data: ROLES.map((role) => ({ ...createUser(role), password: '!' })),
  });
