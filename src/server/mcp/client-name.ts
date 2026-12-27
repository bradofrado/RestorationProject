import { clerkClient } from '@clerk/nextjs/server';

const MAX_LENGTH = 60;
const names = new Map<string, string | undefined>();

/** Public clients can use the address of a document about them as their id */
const readAddress = (clientId: string) => {
  if (!clientId.startsWith('https://')) return undefined;
  const { hostname } = new URL(clientId);
  return /(^|\.)claude\.(ai|com)$/.test(hostname) ? 'Claude' : hostname;
};

/** The app that the person signed in to, such as Claude, for the change log */
export const getClientName = async (clientId: string) => {
  if (names.has(clientId)) return names.get(clientId);
  try {
    const client = await clerkClient();
    const { data } = await client.oauthApplications.list({
      // Clerk also finds an exact client id with this
      nameQuery: clientId,
      limit: 10,
    });
    const app = data.find((x) => x.clientId === clientId);
    const name = (app?.name.trim() || readAddress(clientId))?.slice(
      0,
      MAX_LENGTH
    );
    names.set(clientId, name);
    return name;
  } catch {
    // The name is not worth failing for. The next change asks again.
    console.error('Could not look up the name of an MCP client');
    return undefined;
  }
};
