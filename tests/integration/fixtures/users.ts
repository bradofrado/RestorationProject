import { type Prisma } from '@prisma/client';
import { prisma } from '~/server/db';
import { type User, type UserRole } from '~/utils/types/auth';
import { fakeClerk } from '../support/fake-clerk';

export const ROLES: UserRole[] = ['user', 'edit', 'admin'];

export const createUser = (role: UserRole): User => ({
  id: `test-${role}`,
  name: `Test ${role}`,
  email: `${role}@example.com`,
  role,
});

/**
 * People with a role in the essay that `seedEssayPeople` gets. They have the
 * role `user` on the site. An outsider is a site editor without that essay.
 */
export const ESSAY_PEOPLE = ['owner', 'editor', 'viewer', 'outsider'] as const;
export type EssayPerson = (typeof ESSAY_PEOPLE)[number];
export type Person = UserRole | EssayPerson;

/** The Clerk user that `as(person)` signs in with */
export const getClerkId = (person: Person) => `clerk-${person}`;

export const seedEssayPeople = async (pageId: string) => {
  ESSAY_PEOPLE.forEach((person) =>
    fakeClerk.addUser({ id: getClerkId(person), emails: [] })
  );
  await prisma.user.createMany({
    data: ESSAY_PEOPLE.map((person) => ({
      id: `test-${person}`,
      name: `Test ${person}`,
      email: `${person}@example.com`,
      role: person === 'outsider' ? ('edit' as const) : ('user' as const),
      password: '!',
      clerkId: getClerkId(person),
    })),
  });
  await prisma.essayMember.createMany({
    data: [
      { pageId, userId: 'test-owner', role: 'OWNER' },
      { pageId, userId: 'test-editor', role: 'EDITOR' },
      { pageId, userId: 'test-viewer', role: 'VIEWER' },
    ],
  });
};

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
