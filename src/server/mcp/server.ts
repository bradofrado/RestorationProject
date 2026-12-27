import { clerkInstrumentHandler } from '@clerk/mcp-tools/next';
import { createMcpHandler } from 'mcp-handler';
import { CHANGE_TOOLS } from './change-tools';
import { getAuthOptions } from './config';
import { ESSAY_TOOLS } from './essay-tools';
import { EVENT_TOOLS } from './event-tools';
import { FEEDBACK_TOOLS } from './feedback-tools';
import { GUIDE } from './guide';

/**
 * Handles `/mcp`. Every request needs a token that Clerk issued for exactly
 * this address, and nothing is kept between requests.
 */
export const createHandler = (resourceUrl: string) =>
  clerkInstrumentHandler(
    createMcpHandler(
      (server) =>
        [
          ...EVENT_TOOLS,
          ...ESSAY_TOOLS,
          ...CHANGE_TOOLS,
          ...FEEDBACK_TOOLS,
        ].forEach((register) => register(server)),
      {
        serverInfo: { name: 'witnesses-of-the-restoration', version: '1.0.0' },
        instructions: GUIDE,
      }
    ),
    {
      ...getAuthOptions(resourceUrl),
      // Would send Clerk a report about every call
      reporting: false,
    }
  );
