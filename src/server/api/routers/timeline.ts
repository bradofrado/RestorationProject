import { z } from 'zod';
import { getCategories, getCategory } from '~/server/dao/categoriesDAO';
import { websiteActor } from '~/server/services/actor';
import {
  createEvent,
  deleteEvent,
  updateEvent,
} from '~/server/services/events';
import {
  createTopic,
  setTopicDeleted,
  updateTopic,
} from '~/server/services/topics';
import {
  RestorationTimelineItemSchema,
  TimelineCategorySchema,
} from '~/utils/types/timeline';
import { createTRPCRouter, editableProcedure, publicProcedure } from '../trpc';

export const timelineRouter = createTRPCRouter({
  getCategory: publicProcedure
    .input(z.number())
    .query(async ({ input, ctx }) => {
      await ctx.logger.info(`GetCategory: ${input}`, ctx.session?.user);

      return await getCategory({ id: input, db: ctx.prisma });
    }),
  getCategories: publicProcedure
    .input(
      z.object({
        includeDeleted: z.boolean().optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      await ctx.logger.info(`GetCategories`, ctx.session?.user);

      const categories = await getCategories(ctx.prisma, input.includeDeleted);

      return categories;
    }),
  createCategory: editableProcedure
    .input(TimelineCategorySchema)
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info(
        `CreateCategory: ${JSON.stringify(input)}`,
        ctx.session.user
      );

      return await createTopic({
        db: ctx.prisma,
        actor: websiteActor(ctx.session),
        topic: input,
      });
    }),
  updateCategory: editableProcedure
    .input(TimelineCategorySchema)
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info(
        `UpdateCategory: ${JSON.stringify(input)}`,
        ctx.session.user
      );

      return await updateTopic({
        db: ctx.prisma,
        actor: websiteActor(ctx.session),
        topic: input,
      });
    }),
  deleteCategory: editableProcedure
    .input(
      z.object({
        id: z.number(),
        isDeleted: z.boolean(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info(`DeleteCategory: ${input.id}`, ctx.session.user);

      await setTopicDeleted({
        db: ctx.prisma,
        actor: websiteActor(ctx.session),
        ...input,
      });
    }),
  createTimeline: editableProcedure
    .input(RestorationTimelineItemSchema)
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info(
        `CreateTimeline: ${JSON.stringify(input)}`,
        ctx.session.user
      );

      return await createEvent({
        db: ctx.prisma,
        actor: websiteActor(ctx.session),
        event: input,
      });
    }),
  updateTimeline: editableProcedure
    .input(RestorationTimelineItemSchema)
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info(
        `UpdateTimeline: ${JSON.stringify(input)}`,
        ctx.session.user
      );

      return await updateEvent({
        db: ctx.prisma,
        actor: websiteActor(ctx.session),
        event: input,
      });
    }),
  deleteTimeline: editableProcedure
    .input(z.number())
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info(`DeleteTimeline: ${input}`, ctx.session.user);

      await deleteEvent({
        db: ctx.prisma,
        actor: websiteActor(ctx.session),
        id: input,
      });
    }),
});
