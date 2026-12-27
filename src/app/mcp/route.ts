import { env } from '~/env.mjs';
import { createOffResponse } from '~/server/mcp/config';
import { createHandler } from '~/server/mcp/server';

export const maxDuration = 60;

// Lets clients that run in a browser read the answers and the sign-in challenge
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'Authorization, Content-Type, Mcp-Protocol-Version, Mcp-Method, Mcp-Name',
  'Access-Control-Expose-Headers': 'WWW-Authenticate',
};

let handler: ReturnType<typeof createHandler> | undefined;

const handle = async (request: Request) => {
  if (!env.MCP_RESOURCE_URL) return createOffResponse();
  handler ??= createHandler(env.MCP_RESOURCE_URL);
  const response = await handler(request);
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(CORS_HEADERS)) {
    headers.set(name, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
};

const answerPreflight = () =>
  new Response(null, { status: 204, headers: CORS_HEADERS });

export {
  handle as GET,
  handle as POST,
  handle as DELETE,
  answerPreflight as OPTIONS,
};
