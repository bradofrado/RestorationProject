import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import { getCategories, getCategory } from '~/server/dao/categoriesDAO';
import { revalidateEvents } from '~/server/revalidate';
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
import { canEdit } from '~/utils/can-edit';
import {
  eventFieldsSchema,
  topicFieldsSchema,
  updateEventSchema,
  updateTopicSchema,
} from '~/utils/types/timeline';
import { createTRPCRouter, protectedProcedure, publicProcedure } from '../trpc';

// The services check who may change something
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

      if (input.includeDeleted && !canEdit(ctx.session)) {
        throw new TRPCError({
          code: 'UNAUTHORIZED',
          message: 'Only editors and admins can see deleted topics',
        });
      }
      return await getCategories(ctx.prisma, input.includeDeleted);
    }),
  createCategory: protectedProcedure
    .input(topicFieldsSchema)
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info('CreateCategory', ctx.session.user);

      const topic = await createTopic({
        db: ctx.prisma,
        actor: websiteActor(ctx.session),
        topic: input,
      });
      await revalidateEvents(ctx.prisma);
      return topic;
    }),
  updateCategory: protectedProcedure
    .input(updateTopicSchema)
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info(
        `UpdateCategory: ${input.id}, version ${input.version}`,
        ctx.session.user
      );

      const topic = await updateTopic({
        db: ctx.prisma,
        actor: websiteActor(ctx.session),
        topic: input,
      });
      await revalidateEvents(ctx.prisma);
      return topic;
    }),
  deleteCategory: protectedProcedure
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
      await revalidateEvents(ctx.prisma);
    }),
  createTimeline: protectedProcedure
    .input(eventFieldsSchema)
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info('CreateTimeline', ctx.session.user);

      const event = await createEvent({
        db: ctx.prisma,
        actor: websiteActor(ctx.session),
        event: input,
      });
      await revalidateEvents(ctx.prisma);
      return event;
    }),
  updateTimeline: protectedProcedure
    .input(updateEventSchema)
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info(
        `UpdateTimeline: ${input.id}, version ${input.version}`,
        ctx.session.user
      );

      const event = await updateEvent({
        db: ctx.prisma,
        actor: websiteActor(ctx.session),
        event: input,
      });
      await revalidateEvents(ctx.prisma);
      return event;
    }),
  deleteTimeline: protectedProcedure
    .input(z.number())
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info(`DeleteTimeline: ${input}`, ctx.session.user);

      await deleteEvent({
        db: ctx.prisma,
        actor: websiteActor(ctx.session),
        id: input,
      });
      await revalidateEvents(ctx.prisma);
    }),
});
