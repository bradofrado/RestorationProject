import { env } from '~/env.mjs';
import { EmptyLogger, MainLogger } from './api/logs';
import { PrismaLoggerDAO } from './dao/LogDAO';
import { prisma } from './db';

/** Only writes in production */
export const logger =
  env.NODE_ENV == 'production'
    ? new MainLogger(new PrismaLoggerDAO(prisma))
    : new EmptyLogger();
