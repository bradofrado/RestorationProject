/** @jest-environment node */
import { MainLogger } from '~/server/api/logs';
import { authRouter } from '~/server/api/routers/auth';
import { authOptions } from '~/server/auth';
import { type Log } from '~/utils/types/logger';

const mockFindFirst = jest.fn();
jest.mock('src/server/db', () => ({
  prisma: { user: { findFirst: () => mockFindFirst() as unknown } },
}));
jest.mock('src/env.mjs', () => ({ env: { NODE_ENV: 'test' } }));
// CI does not build argon2's native part
jest.mock('argon2', () => ({
  hash: () => Promise.resolve('hashed'),
  verify: () => Promise.resolve(true),
}));
// superjson only ships as an ES module, which Jest does not transform
jest.mock('superjson', () => ({
  serialize: (x: unknown) => x,
  deserialize: (x: unknown) => x,
}));

const input = { name: 'Name', email: 'a@example.com', password: 'my-secret' };
const user = { ...input, id: '1', image: null, role: 'user' };

const methods = ['log', 'info', 'warn', 'error', 'debug'] as const;
let printed: unknown[][];

beforeEach(() => {
  printed = [];
  methods.forEach((method) =>
    jest.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      printed.push(args);
    })
  );
});
afterEach(() => jest.restoreAllMocks());

it('logs that a signup happened, without what the person typed', async () => {
  const saved: Log[] = [];
  const create = (log: Log) => {
    saved.push(log);
    return Promise.resolve(log);
  };
  const caller = authRouter.createCaller({
    session: null,
    logger: new MainLogger({ create }),
    prisma: {
      user: {
        findFirst: () => Promise.resolve(null),
        create: () => Promise.resolve(user),
      },
      account: { create: () => Promise.resolve({}) },
    },
  } as unknown as Parameters<typeof authRouter.createCaller>[0]);

  await caller.signup(input);

  expect(printed).toEqual([['Signup']]);
  expect(saved).toMatchObject([{ message: 'Signup', user: null }]);
});

it('prints nothing when someone logs in', async () => {
  mockFindFirst.mockResolvedValue({ ...user, password: 'hashed' });
  const { authorize } = (
    authOptions.providers[0] as unknown as {
      options: { authorize: (credentials: object) => Promise<unknown> };
    }
  ).options;

  expect(await authorize(input)).toMatchObject({ id: '1' });
  expect(printed).toEqual([]);
});
