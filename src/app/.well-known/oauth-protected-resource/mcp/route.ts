import {
  metadataCorsHandler,
  protectedResourceMetadataHandler,
} from '@clerk/mcp-tools/next';
import { env } from '~/env.mjs';
import { createOffResponse, getAuthOptions } from '~/server/mcp/config';

/** Tells Claude where to sign in for `/mcp` */
export const GET = (request: Request) =>
  env.MCP_RESOURCE_URL
    ? protectedResourceMetadataHandler({
        ...getAuthOptions(env.MCP_RESOURCE_URL),
        properties: { resource_name: 'Witnesses of the Restoration' },
      })(request)
    : createOffResponse();

export const OPTIONS = metadataCorsHandler();
