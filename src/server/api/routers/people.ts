import { z } from 'zod';
import { websiteActor } from '~/server/services/actor';
import { changeRole, searchPeople } from '~/server/services/people';
import { userRoleSchema } from '~/utils/types/auth';
import { createTRPCRouter, protectedProcedure } from '../trpc';

// The services check that someone is an admin
export const peopleRouter = createTRPCRouter({
  search: protectedProcedure
    .input(z.string().trim().max(200))
    .query(async ({ input, ctx }) => {
      // The search is often an email, so it is not logged
      await ctx.logger.info('SearchPeople', ctx.viewer);

      return await searchPeople({
        db: ctx.prisma,
        actor: websiteActor(ctx.viewer),
        search: input,
      });
    }),
  changeRole: protectedProcedure
    .input(z.object({ userId: z.string(), role: userRoleSchema }))
    .mutation(async ({ input, ctx }) => {
      // The service writes the log entry, together with the change
      await changeRole({
        db: ctx.prisma,
        actor: websiteActor(ctx.viewer),
        ...input,
      });
    }),
});
