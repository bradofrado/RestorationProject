import { AsyncLocalStorage } from 'node:async_hooks';
import { type Session } from 'next-auth';

/** Who sends the request that is being handled. Replaces the site's sign-in. */
export const requestSession = new AsyncLocalStorage<Session | null>();
