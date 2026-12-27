import { type McpAuthOptions } from '@clerk/mcp-tools/next';
import { clerkClient } from '@clerk/nextjs/server';
import { env } from '~/env.mjs';
import { type UserRole } from '~/utils/types/auth';

/** Release 5 opens it to everyone with an account, and removes this */
export const ALLOWED_ROLES: UserRole[] = ['admin'];

/** For the endpoint and its sign-in metadata, which have to agree */
export const getAuthOptions = (resourceUrl: string) =>
  ({
    // Clerk refuses tokens that were issued for any other address
    resourceUrl,
    requiredScopes: ['profile'],
    // Asks for a token right away, which makes Claude show its sign-in
    discoverable: false,
    // Also finds the keys of the temporary instance that `pnpm dev` can use
    clerkClient: () => clerkClient(),
  } satisfies McpAuthOptions);

/** The full address of a page, for links in answers */
export const getSiteUrl = (path: string) =>
  new URL(path, env.MCP_RESOURCE_URL).href;

export const createOffResponse = () =>
  Response.json({ error: 'The MCP server is not set up' }, { status: 503 });
