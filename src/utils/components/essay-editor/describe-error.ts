import { TRPCClientError } from '@trpc/client';

export const getErrorCode = (error: unknown) =>
  error instanceof TRPCClientError
    ? (error.data as { code?: string } | null)?.code
    : undefined;

/** What someone can do about a request that failed */
export const describeError = (error: unknown) => {
  switch (getErrorCode(error)) {
    case 'UNAUTHORIZED':
      return 'Sign in again in another tab, then try again';
    case 'BAD_REQUEST':
    case 'FORBIDDEN':
      return (error as Error).message;
    case 'NOT_FOUND':
      return 'This essay was deleted';
    default:
      return 'Check your connection, then try again';
  }
};
