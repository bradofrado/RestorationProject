import { POST } from '~/app/mcp/route';
import { type UserRole } from '~/utils/types/auth';
import { getClerkId } from '../fixtures/users';
import { TEST_ENV } from './env';
import { createToken } from './tokens';

/** Sends a request to the site's own route, as Claude does */
export const sendMcp = (
  token: string | null,
  method: string,
  params: object = {}
) =>
  POST(
    new Request(TEST_ENV.MCP_RESOURCE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'Mcp-Protocol-Version': '2025-06-18',
        ...(token !== null && { Authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    })
  );

/** The answer to a request that is let through */
export const askMcp = async <T>(
  token: string,
  method: string,
  params?: object
): Promise<T> => {
  const response = await sendMcp(token, method, params);
  const body = await response.text();
  if (response.status !== 200) throw new Error(`${response.status}: ${body}`);
  // It can answer with one JSON text, or with a stream of events
  const json = body.trimStart().startsWith('{')
    ? body
    : body
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice('data:'.length))
        .join('');
  const { result, error } = JSON.parse(json) as { result: T; error?: object };
  if (error) throw new Error(JSON.stringify(error));
  return result;
};

/** Calls a tool, and returns its answer or why it was refused */
export const callTool = async (token: string, name: string, args: object) => {
  const { content, isError } = await askMcp<{
    content: { text: string }[];
    isError?: boolean;
  }>(token, 'tools/call', { name, arguments: args });
  const text = content[0]?.text ?? '';
  return isError
    ? { refusal: text }
    : { answer: JSON.parse(text) as Record<string, unknown> };
};

/** Claude, connected by someone with this role */
export const claudeFor = (role: UserRole) => {
  const call = (name: string, args: object = {}) =>
    callTool(createToken(getClerkId(role)), name, args);
  return {
    call,
    /** The answer of a call that has to work */
    ask: async <T = Record<string, unknown>>(name: string, args?: object) => {
      const { answer, refusal } = await call(name, args);
      if (!answer) throw new Error(`${name} was refused: ${refusal ?? ''}`);
      return answer as T;
    },
    /** The message of a call that has to be refused */
    refusal: async (name: string, args?: object) => {
      const { refusal } = await call(name, args);
      if (refusal === undefined) throw new Error(`${name} was not refused`);
      return refusal;
    },
  };
};
