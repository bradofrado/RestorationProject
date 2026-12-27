import { z } from 'zod';
import {
  createTRPCRouter,
  protectedProcedure,
  publicProcedure,
} from '~/server/api/trpc';
import {
  checkEssayRevision,
  getEssayDraft,
  listEssays,
} from '~/server/dao/essayDAO';
import { getPages } from '~/server/dao/pageDAO';
import { revalidateEssays } from '~/server/revalidate';
import { websiteActor } from '~/server/services/actor';
import { whereCanSee } from '~/server/services/essay-access';
import {
  createEssay,
  deleteEssay,
  publishEssay,
  saveEssayDraft,
  unpublishEssay,
  updateEssayDetails,
} from '~/server/services/essays';
import { essayDetailsSchema } from '~/utils/essay-document/details';
import { essayDraftSchema } from '~/utils/essay-document/schema';

export const pageRouter = createTRPCRouter({
  getPages: publicProcedure.query(async ({ ctx }) => {
    await ctx.logger.info('GetPages', ctx.viewer ?? undefined);

    return await getPages({
      db: ctx.prisma,
      where: whereCanSee(ctx.viewer && websiteActor(ctx.viewer)),
    });
  }),
  /** The essays whose drafts this person can open */
  getEssays: protectedProcedure.query(async ({ ctx }) => {
    await ctx.logger.info('GetEssays', ctx.viewer);

    return await listEssays(ctx.prisma, websiteActor(ctx.viewer));
  }),
  getPageNames: publicProcedure.query(async ({ ctx }) => {
    await ctx.logger.info('GetPageNames', ctx.viewer ?? undefined);

    const pages = await ctx.prisma.page.findMany({
      select: { url: true },
      where: {
        isDeleted: false,
        AND: whereCanSee(ctx.viewer && websiteActor(ctx.viewer)),
      },
    });

    return pages.map((x) => x.url);
  }),
  getEssayDraft: protectedProcedure
    .input(z.string())
    .query(async ({ input, ctx }) => {
      await ctx.logger.info(`GetEssayDraft: ${input}`, ctx.viewer);

      return await getEssayDraft({
        db: ctx.prisma,
        viewer: websiteActor(ctx.viewer),
        pageId: input,
      });
    }),
  // An open editor asks every 15 seconds, so this is not logged
  checkEssayRevision: protectedProcedure
    .input(z.object({ pageId: z.string(), revision: z.number().int() }))
    .query(({ input, ctx }) =>
      checkEssayRevision({
        db: ctx.prisma,
        viewer: websiteActor(ctx.viewer),
        ...input,
      })
    ),
  saveEssayDraft: protectedProcedure
    .input(
      z.object({
        pageId: z.string(),
        revision: z.number().int(),
        document: essayDraftSchema,
      })
    )
    .mutation(async ({ input, ctx }) => {
      // Drafts save often, so this does not log the document
      await ctx.logger.info(
        `SaveEssayDraft: ${input.pageId}, revision ${input.revision}`,
        ctx.viewer
      );

      return await saveEssayDraft({
        db: ctx.prisma,
        actor: websiteActor(ctx.viewer),
        ...input,
      });
    }),
  publishEssay: protectedProcedure
    .input(z.object({ pageId: z.string(), revision: z.number().int() }))
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info(
        `PublishEssay: ${input.pageId}, revision ${input.revision}`,
        ctx.viewer
      );

      const { url } = await publishEssay({
        db: ctx.prisma,
        actor: websiteActor(ctx.viewer),
        ...input,
      });
      revalidateEssays(url);
    }),
  unpublishEssay: protectedProcedure
    .input(z.string())
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info(`UnpublishEssay: ${input}`, ctx.viewer);

      const { url } = await unpublishEssay({
        db: ctx.prisma,
        actor: websiteActor(ctx.viewer),
        pageId: input,
      });
      revalidateEssays(url);
    }),
  createEssay: protectedProcedure
    .input(essayDetailsSchema)
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info('CreateEssay', ctx.viewer);

      const { id } = await createEssay({
        db: ctx.prisma,
        actor: websiteActor(ctx.viewer),
        details: input,
      });
      return { id };
    }),
  updateEssayDetails: protectedProcedure
    .input(z.object({ pageId: z.string(), details: essayDetailsSchema }))
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info(`UpdateEssayDetails: ${input.pageId}`, ctx.viewer);

      const { oldUrl } = await updateEssayDetails({
        db: ctx.prisma,
        actor: websiteActor(ctx.viewer),
        ...input,
      });
      revalidateEssays(oldUrl, input.details.url);
    }),
  deletePage: protectedProcedure
    .input(z.string())
    .mutation(async ({ ctx, input }) => {
      await ctx.logger.info(`DeletePage: ${input}`, ctx.viewer);

      const { url } = await deleteEssay({
        db: ctx.prisma,
        actor: websiteActor(ctx.viewer),
        pageId: input,
      });
      revalidateEssays(url);
    }),
});
