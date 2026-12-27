import { clerkInstrumentHandler } from '@clerk/mcp-tools/next';
import { type Implementation } from '@modelcontextprotocol/server';
import { createMcpHandler } from 'mcp-handler';
import { CHANGE_TOOLS } from './change-tools';
import { getAuthOptions, getSiteUrl } from './config';
import { ESSAY_TOOLS } from './essay-tools';
import { EVENT_TOOLS } from './event-tools';
import { FEEDBACK_TOOLS } from './feedback-tools';
import { GUIDE } from './guide';

/** Apps that do not read the icons look for a favicon, often an old copy */
const getServerInfo = (): Implementation => ({
  name: 'witnesses-of-the-restoration',
  version: '1.0.0',
  // The files in `src/app`. Not every app can show an SVG.
  icons: [
    {
      src: getSiteUrl('/apple-icon.png'),
      mimeType: 'image/png',
      sizes: ['180x180'],
    },
    { src: getSiteUrl('/icon.svg'), mimeType: 'image/svg+xml', sizes: ['any'] },
  ],
});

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
        serverInfo: getServerInfo(),
        instructions: GUIDE,
      }
    ),
    {
      ...getAuthOptions(resourceUrl),
      // Would send Clerk a report about every call
      reporting: false,
    }
  );
