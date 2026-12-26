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
import {
  createTRPCRouter,
  editableProcedure,
  protectedProcedure,
} from '../trpc';

export const historyRouter = createTRPCRouter({
  getChanges: editableProcedure
    .input(historyFilterSchema.extend({ cursor: z.string().optional() }))
    .query(async ({ input: { cursor, ...filter }, ctx }) => {
      await ctx.logger.info('GetChanges', ctx.session.user);

      return await getChanges({ db: ctx.prisma, filter, cursor });
    }),
  getChange: editableProcedure
    .input(z.string())
    .query(async ({ input, ctx }) => {
      await ctx.logger.info(`GetChange: ${input}`, ctx.session.user);

      return await getChange({ db: ctx.prisma, id: input });
    }),
  getAuthors: editableProcedure.query(async ({ ctx }) => {
    await ctx.logger.info('GetAuthors', ctx.session.user);

    return await getChangeAuthors(ctx.prisma);
  }),
  // The services check who may change something
  undoChange: protectedProcedure
    .input(z.string())
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info(`UndoChange: ${input}`, ctx.session.user);

      const { changeId, isTimelineChanged, essayUrls } = await undoChange({
        db: ctx.prisma,
        actor: websiteActor(ctx.session),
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
        ctx.session.user
      );

      return await restoreEssayVersion({
        db: ctx.prisma,
        actor: websiteActor(ctx.session),
        ...input,
      });
    }),
});
