import { createClerkClient } from '@clerk/backend';
import { generateKeyPairSync, type KeyObject, sign } from 'node:crypto';
import { TEST_ENV } from './env';

const PUBLISHABLE_KEY = `pk_test_${btoa('clerk.witnesses.test$')}`;

const createKeys = () => generateKeyPairSync('rsa', { modulusLength: 2048 });
const keys = createKeys();
/** The keys of some other sign-in service */
export const foreignKeys = createKeys();

/**
 * Clerk's own code, which checks tokens against our key instead of asking Clerk
 * for one. It therefore needs no network, and refuses what Clerk would refuse.
 */
const client = createClerkClient({
  publishableKey: PUBLISHABLE_KEY,
  secretKey: 'sk_test_made_up',
  jwtKey: keys.publicKey.export({ type: 'spki', format: 'pem' }).toString(),
});
export const tokenVerifier = {
  authenticateRequest: client.authenticateRequest.bind(client),
};

interface TokenOptions {
  /** Null leaves it out, as Clerk does without "Include Audience" */
  audience?: string | null;
  scope?: string;
  clientId?: string;
  /** In seconds from now */
  expiresIn?: number;
  key?: KeyObject;
}

const encode = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

/** An access token such as Clerk gives to Claude after someone signs in */
export const createToken = (
  clerkId: string,
  {
    audience = TEST_ENV.MCP_RESOURCE_URL,
    scope = 'profile',
    clientId = 'claude-client',
    expiresIn = 600,
    key = keys.privateKey,
  }: TokenOptions = {}
) => {
  const now = Math.floor(Date.now() / 1000);
  const content = [
    encode({ alg: 'RS256', typ: 'at+jwt', kid: 'test' }),
    encode({
      iss: 'https://clerk.witnesses.test',
      sub: clerkId,
      client_id: clientId,
      jti: `oat_${now}`,
      scope,
      ...(audience !== null && { aud: audience }),
      iat: now - 3600,
      nbf: now - 3600,
      exp: now + expiresIn,
    }),
  ].join('.');
  const signature = sign('sha256', Buffer.from(content), key);
  return `${content}.${signature.toString('base64url')}`;
};
