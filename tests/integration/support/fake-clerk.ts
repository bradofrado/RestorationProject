import { ClerkAPIResponseError } from '@clerk/backend/errors';
import { AsyncLocalStorage } from 'node:async_hooks';
import { type ClerkAccount } from '~/server/accounts';

/** The Clerk user who sends the request that is being handled */
export const requestClerkId = new AsyncLocalStorage<string | null>();

interface FakeUserInput {
  id?: string;
  externalId?: string;
  fullName?: string;
  /** The first one is the primary address */
  emails: { address: string; isVerified: boolean }[];
}

interface CreateUserInput {
  externalId?: string;
  emailAddress?: string[];
  emailAddressIdentificationStatus?: ('verified' | 'reserved')[];
  passwordDigest?: string;
  passwordHasher?: string;
}

const createError = (status: number, message: string) =>
  new ClerkAPIResponseError(message, {
    status,
    data: [{ code: 'fake', message, long_message: message }],
  });

/** Keeps users in memory, in place of Clerk. Nothing here uses the network. */
class FakeClerk {
  private users: ClerkAccount[] = [];
  /** What the import sent, with the password hashes */
  created: CreateUserInput[] = [];
  /** How often the site asked for the whole user, which is limited */
  lookups = 0;
  /** Errors that the next calls to `createUser` give */
  failures: Error[] = [];

  reset() {
    this.users = [];
    this.created = [];
    this.lookups = 0;
    this.failures = [];
  }

  addUser({ id, externalId, fullName, emails }: FakeUserInput) {
    const addresses = emails.map(({ address }) => address.toLowerCase());
    if (
      this.users.some(({ emailAddresses }) =>
        emailAddresses.some((x) => addresses.includes(x.emailAddress))
      )
    ) {
      throw createError(422, 'That email address is taken.');
    }
    // Such as someone from the setup, who now has an email
    this.users = this.users.filter((user) => user.id !== id);
    const user: ClerkAccount = {
      id: id ?? `clerk-new-${this.users.length + 1}`,
      externalId: externalId ?? null,
      fullName: fullName ?? null,
      banned: false,
      primaryEmailAddressId: emails.length ? 'email-0' : null,
      emailAddresses: emails.map(({ isVerified }, i) => ({
        id: `email-${i}`,
        emailAddress: addresses[i] ?? '',
        verification: isVerified ? { status: 'verified' } : null,
      })),
    };
    this.users.push(user);
    return user;
  }

  /** Tokens that were given before stay valid, as they do with Clerk */
  ban(id: string) {
    this.users = this.users.map((user) =>
      user.id === id ? { ...user, banned: true } : user
    );
  }

  auth = () => Promise.resolve({ userId: requestClerkId.getStore() ?? null });

  currentUser = () => {
    this.lookups++;
    const id = requestClerkId.getStore();
    return Promise.resolve(this.users.find((user) => user.id === id) ?? null);
  };

  /** The apps that people sign in to with OAuth */
  oauthApps = [{ clientId: 'claude-client', name: 'Claude' }];

  /** The part of Clerk's backend API that the site and the import use */
  client = {
    oauthApplications: {
      list: ({ nameQuery }: { nameQuery: string }) => {
        const data = this.oauthApps.filter((x) => x.clientId === nameQuery);
        return Promise.resolve({ data, totalCount: data.length });
      },
    },
    users: {
      getUser: (id: string) => {
        this.lookups++;
        const user = this.users.find((user) => user.id === id);
        if (!user) throw createError(404, 'not found');
        return Promise.resolve(user);
      },
      getUserList: ({
        externalId,
        emailAddress,
      }: {
        externalId?: string[];
        emailAddress?: string[];
      }) => {
        const data = this.users.filter(
          (user) =>
            externalId?.includes(user.externalId ?? '') ||
            user.emailAddresses.some((x) =>
              emailAddress?.includes(x.emailAddress)
            )
        );
        return Promise.resolve({ data, totalCount: data.length });
      },
      createUser: async (input: CreateUserInput) => {
        const failure = this.failures.shift();
        if (failure) throw failure;
        const user = this.addUser({
          externalId: input.externalId,
          emails: (input.emailAddress ?? []).map((address, i) => ({
            address,
            isVerified:
              input.emailAddressIdentificationStatus?.[i] !== 'reserved',
          })),
        });
        this.created.push(input);
        return Promise.resolve(user);
      },
    },
  };
}

export const fakeClerk = new FakeClerk();
export { createError as createClerkError };
