import { isClerkAuthInfo } from '@clerk/mcp-tools/next';
import { clerkClient } from '@clerk/nextjs/server';
import {
  type CallToolResult,
  type McpServer,
  type ToolAnnotations,
} from '@modelcontextprotocol/server';
import { type z } from 'zod4';
import { REFUSALS } from '~/server/accounts';
import { getAccountOf } from '~/server/auth';
import { type Db, prisma } from '~/server/db';
import { logger } from '~/server/logger';
import { type Actor } from '~/server/services/actor';
import { ServiceError } from '~/server/services/error';
import { getClientName } from './client-name';

interface ToolContext {
  db: Db;
  actor: Actor;
}

interface ToolDefinition<S extends z.ZodObject> {
  name: string;
  title: string;
  description: string;
  inputSchema: S;
  annotations: ToolAnnotations;
  run: (input: z.infer<S>, context: ToolContext) => Promise<object>;
}

export type Tool = (server: McpServer) => void;

const createText = (text: string): CallToolResult => ({
  content: [{ type: 'text', text }],
});
const createError = (text: string): CallToolResult => ({
  ...createText(text),
  isError: true,
});

/** Such as "events.2.links: An event needs a link" */
const describeRefusal = ({ message, path }: ServiceError) =>
  path.length ? `${path.join('.')}: ${message}` : message;

/**
 * Reads the role again on every call, so that lowering it works right away. A
 * ban has to be asked for too: Clerk's tokens for apps are valid for a day, and
 * are checked without asking Clerk. If Clerk does not answer, the call fails.
 */
const getAccount = async (clerkId: string) => {
  const client = await clerkClient();
  const clerkUser = await client.users.getUser(clerkId);
  if (clerkUser.banned) {
    throw new ServiceError('UNAUTHORIZED', REFUSALS.banned);
  }
  const { user, refusal } = await getAccountOf(clerkId, () =>
    Promise.resolve(clerkUser)
  );
  if (!user) {
    throw new ServiceError('UNAUTHORIZED', refusal ?? 'There is no account');
  }
  return user;
};

/** A tool that knows who calls it, and says why it refuses something */
export const defineTool =
  <S extends z.ZodObject>({
    name,
    run,
    ...definition
  }: ToolDefinition<S>): Tool =>
  (server) => {
    const isReadOnly = definition.annotations.readOnlyHint === true;
    const call = async (
      input: z.infer<S>,
      authInfo: unknown
    ): Promise<CallToolResult> => {
      const auth = authInfo as Parameters<typeof isClerkAuthInfo>[0];
      if (!isClerkAuthInfo(auth)) return createError('Not signed in');
      try {
        const user = await getAccount(auth.extra.userId);
        await logger.info(`MCP: ${name}`, user);
        const actor: Actor = {
          userId: user.id,
          name: user.name,
          role: user.role,
          via: 'MCP',
          clientName: isReadOnly
            ? undefined
            : await getClientName(auth.clientId),
        };
        return createText(
          JSON.stringify(await run(input, { db: prisma, actor }))
        );
      } catch (error) {
        if (error instanceof ServiceError) {
          return createError(describeRefusal(error));
        }
        // The message of an unknown error can hold what someone sent
        const { name: type, code } = error as { name?: string; code?: string };
        console.error(`MCP: ${name} failed`, { type, code });
        return createError(
          isReadOnly
            ? 'Something went wrong on the site. Try again later'
            : 'Something went wrong on the site. Look at what is there now before you try again, because the change may have been saved'
        );
      }
    };
    server.registerTool(
      name,
      { ...definition, inputSchema: definition.inputSchema as z.ZodObject },
      (input, context) => call(input as z.infer<S>, context.http?.authInfo)
    );
  };
