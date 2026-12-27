import { z } from 'zod';
import {
  countPendingSuggestions,
  getOwnSuggestions,
  getPendingSuggestions,
} from '~/server/dao/suggestionDAO';
import { revalidateEvents } from '~/server/revalidate';
import { websiteActor } from '~/server/services/actor';
import { createEvents } from '~/server/services/events';
import {
  approveSuggestion,
  rejectSuggestion,
  withdrawSuggestion,
} from '~/server/services/suggestions';
import {
  approveSuggestionSchema,
  rejectSuggestionSchema,
  suggestedEventSchema,
} from '~/utils/types/suggestions';
import {
  createTRPCRouter,
  criticalProcedure,
  protectedProcedure,
} from '../trpc';

const pageSchema = z.object({ cursor: z.string().optional() });

// The services check who may change something
export const suggestionsRouter = createTRPCRouter({
  suggestEvent: protectedProcedure
    .input(suggestedEventSchema)
    .mutation(async ({ input: { links, reason, ...event }, ctx }) => {
      await ctx.logger.info('SuggestEvent', ctx.viewer);

      const { changeId } = await createEvents({
        db: ctx.prisma,
        actor: websiteActor(ctx.viewer),
        reason,
        // Also for editors, who use this form when they want a review
        isSuggestion: true,
        events: [
          {
            ...event,
            x: null,
            y: null,
            mapImage: null,
            links: links.map(({ link, note }) => ({ link, note })),
            quotes: links.flatMap(({ link, quote }) =>
              quote ? { link, quote } : []
            ),
          },
        ],
      });
      return { changeId };
    }),
  getMine: protectedProcedure
    .input(pageSchema)
    .query(async ({ input, ctx }) => {
      await ctx.logger.info('GetMySuggestions', ctx.viewer);

      return await getOwnSuggestions({
        db: ctx.prisma,
        authorId: ctx.viewer.id,
        ...input,
      });
    }),
  withdraw: protectedProcedure
    .input(z.string())
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info(`WithdrawSuggestion: ${input}`, ctx.viewer);

      await withdrawSuggestion({
        db: ctx.prisma,
        actor: websiteActor(ctx.viewer),
        changeId: input,
      });
    }),
  countPending: criticalProcedure.query(({ ctx }) =>
    countPendingSuggestions(ctx.prisma)
  ),
  getPending: criticalProcedure
    .input(pageSchema)
    .query(async ({ input, ctx }) => {
      await ctx.logger.info('GetPendingSuggestions', ctx.viewer);

      return await getPendingSuggestions({ db: ctx.prisma, ...input });
    }),
  approve: protectedProcedure
    .input(approveSuggestionSchema)
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info(`ApproveSuggestion: ${input.changeId}`, ctx.viewer);

      await approveSuggestion({
        db: ctx.prisma,
        actor: websiteActor(ctx.viewer),
        ...input,
      });
      await revalidateEvents(ctx.prisma);
    }),
  reject: protectedProcedure
    .input(rejectSuggestionSchema)
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info(`RejectSuggestion: ${input.changeId}`, ctx.viewer);

      await rejectSuggestion({
        db: ctx.prisma,
        actor: websiteActor(ctx.viewer),
        ...input,
      });
    }),
});
