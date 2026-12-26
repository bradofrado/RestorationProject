import { Prisma } from '@prisma/client';

type ServiceErrorCode =
  | 'UNAUTHORIZED'
  | 'BAD_REQUEST'
  | 'NOT_FOUND'
  | 'CONFLICT';

/** A request that a service refuses. The message is safe to show to anyone. */
export class ServiceError extends Error {
  constructor(readonly code: ServiceErrorCode, message: string) {
    super(message);
    this.name = 'ServiceError';
  }
}

/** https://www.prisma.io/docs/orm/reference/error-reference */
export const isPrismaError = (error: unknown, code: string) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
