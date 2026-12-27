import { z } from 'zod';
import { websiteActor } from '~/server/services/actor';
import { getFeedback } from '~/server/services/feedback';
import { feedbackFilterSchema } from '~/utils/types/feedback';
import { createTRPCRouter, protectedProcedure } from '../trpc';

// The service checks that someone is an admin
export const feedbackRouter = createTRPCRouter({
  getFeedback: protectedProcedure
    .input(feedbackFilterSchema.extend({ cursor: z.string().optional() }))
    .query(async ({ input: { cursor, ...filter }, ctx }) => {
      await ctx.logger.info('GetFeedback', ctx.viewer);

      return await getFeedback({
        db: ctx.prisma,
        actor: websiteActor(ctx.viewer),
        filter,
        cursor,
      });
    }),
});
