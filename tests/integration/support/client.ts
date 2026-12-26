import { createTRPCProxyClient, httpLink } from '@trpc/client';
import superjson from 'superjson';
import { GET, POST } from '~/app/api/trpc/[trpc]/route';
import { type AppRouter } from '~/server/api/root';
import { type UserRole } from '~/utils/types/auth';
import { createUser } from '../fixtures/users';
import { requestSession } from './session';

export type Visitor = UserRole | 'signed out';

/** A client whose requests go to the site's own route, sent by this visitor */
export const as = (visitor: Visitor) => {
  const session =
    visitor === 'signed out'
      ? null
      : { user: createUser(visitor), expires: '2100-01-01T00:00:00.000Z' };

  return createTRPCProxyClient<AppRouter>({
    transformer: superjson,
    links: [
      httpLink({
        url: 'http://localhost/api/trpc',
        fetch: (input, init) => {
          const request = new Request(input as string, init as RequestInit);
          const handler = request.method === 'GET' ? GET : POST;
          return requestSession.run(session, () => handler(request));
        },
      }),
    ],
  });
};

/** The code and message of a request that has to be refused */
export const refusal = async (request: Promise<unknown>) => {
  try {
    await request;
  } catch (error) {
    const { message, data } = error as Error & { data?: { code?: string } };
    return { code: data?.code, message };
  }
  throw new Error('The request was not refused');
};
