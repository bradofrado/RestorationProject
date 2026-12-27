import { z } from 'zod';
import {
  getChange,
  getChangeAuthors,
  getChanges,
} from '~/server/dao/changeDAO';
import { revalidateEssays, revalidateEvents } from '~/server/revalidate';
import { websiteActor } from '~/server/services/actor';
import { restoreEssayVersion } from '~/server/services/essays';
import { undoChange } from '~/server/services/undo';
import { historyFilterSchema } from '~/utils/types/history';
import { createTRPCRouter, protectedProcedure } from '../trpc';

// The database functions and services check what someone may see and change
export const historyRouter = createTRPCRouter({
  getChanges: protectedProcedure
    .input(historyFilterSchema.extend({ cursor: z.string().optional() }))
    .query(async ({ input: { cursor, ...filter }, ctx }) => {
      await ctx.logger.info('GetChanges', ctx.viewer);

      return await getChanges({
        db: ctx.prisma,
        viewer: websiteActor(ctx.viewer),
        filter,
        cursor,
      });
    }),
  getChange: protectedProcedure
    .input(z.string())
    .query(async ({ input, ctx }) => {
      await ctx.logger.info(`GetChange: ${input}`, ctx.viewer);

      return await getChange({
        db: ctx.prisma,
        viewer: websiteActor(ctx.viewer),
        id: input,
      });
    }),
  getAuthors: protectedProcedure.query(async ({ ctx }) => {
    await ctx.logger.info('GetAuthors', ctx.viewer);

    return await getChangeAuthors(ctx.prisma, websiteActor(ctx.viewer));
  }),
  undoChange: protectedProcedure
    .input(z.string())
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info(`UndoChange: ${input}`, ctx.viewer);

      const { changeId, isTimelineChanged, essayUrls } = await undoChange({
        db: ctx.prisma,
        actor: websiteActor(ctx.viewer),
        changeId: input,
      });
      if (isTimelineChanged) await revalidateEvents(ctx.prisma);
      if (essayUrls.length) revalidateEssays(...essayUrls);
      return { changeId };
    }),
  restoreEssayVersion: protectedProcedure
    .input(z.object({ entryId: z.string(), side: z.enum(['before', 'after']) }))
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info(
        `RestoreEssayVersion: ${input.entryId}, ${input.side}`,
        ctx.viewer
      );

      return await restoreEssayVersion({
        db: ctx.prisma,
        actor: websiteActor(ctx.viewer),
        ...input,
      });
    }),
});
