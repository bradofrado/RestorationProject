import { clerkMiddleware } from '@clerk/nextjs/server';

/**
 * Only lets `getViewer()` read who is signed in. It protects no address: pages,
 * procedures and routes check that themselves, and `/mcp` and `/.well-known`
 * will have their own sign-in.
 */
export default clerkMiddleware();

export const config = {
  // Every page asks who is signed in, so this only skips files
  matcher: ['/((?!_next/|favicon\\.ico).*)'],
};
