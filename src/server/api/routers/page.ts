import { z } from 'zod';
import {
  createTRPCRouter,
  editableProcedure,
  protectedProcedure,
  publicProcedure,
} from '~/server/api/trpc';
import { getEssayDraft } from '~/server/dao/essayDAO';
import { getPages } from '~/server/dao/pageDAO';
import { revalidateEssays } from '~/server/revalidate';
import { websiteActor } from '~/server/services/actor';
import {
  createEssay,
  deleteEssay,
  publishEssay,
  saveEssayDraft,
  unpublishEssay,
  updateEssayDetails,
} from '~/server/services/essays';
import { canEdit } from '~/utils/can-edit';
import { essayDetailsSchema } from '~/utils/essay-document/details';
import { essayDraftSchema } from '~/utils/essay-document/schema';

export const pageRouter = createTRPCRouter({
  getPages: publicProcedure.query(async ({ ctx }) => {
    await ctx.logger.info('GetPages', ctx.session?.user);

    return await getPages({
      db: ctx.prisma,
      isPublished: canEdit(ctx.session) ? undefined : true,
    });
  }),
  getPageNames: publicProcedure.query(async ({ ctx }) => {
    await ctx.logger.info('GetPageNames', ctx.session?.user);

    const pages = await ctx.prisma.page.findMany({
      select: { url: true },
      where: {
        isDeleted: false,
        isPublished: canEdit(ctx.session) ? undefined : true,
      },
    });

    return pages.map((x) => x.url);
  }),
  getEssayDraft: editableProcedure
    .input(z.string())
    .query(async ({ input, ctx }) => {
      await ctx.logger.info(`GetEssayDraft: ${input}`, ctx.session.user);

      return await getEssayDraft({ db: ctx.prisma, pageId: input });
    }),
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
        ctx.session.user
      );

      return await saveEssayDraft({
        db: ctx.prisma,
        actor: websiteActor(ctx.session),
        ...input,
      });
    }),
  publishEssay: protectedProcedure
    .input(z.object({ pageId: z.string(), revision: z.number().int() }))
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info(
        `PublishEssay: ${input.pageId}, revision ${input.revision}`,
        ctx.session.user
      );

      const { url } = await publishEssay({
        db: ctx.prisma,
        actor: websiteActor(ctx.session),
        ...input,
      });
      revalidateEssays(url);
    }),
  unpublishEssay: protectedProcedure
    .input(z.string())
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info(`UnpublishEssay: ${input}`, ctx.session.user);

      const { url } = await unpublishEssay({
        db: ctx.prisma,
        actor: websiteActor(ctx.session),
        pageId: input,
      });
      revalidateEssays(url);
    }),
  createEssay: protectedProcedure
    .input(essayDetailsSchema)
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info('CreateEssay', ctx.session.user);

      return await createEssay({
        db: ctx.prisma,
        actor: websiteActor(ctx.session),
        details: input,
      });
    }),
  updateEssayDetails: protectedProcedure
    .input(z.object({ pageId: z.string(), details: essayDetailsSchema }))
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info(
        `UpdateEssayDetails: ${input.pageId}`,
        ctx.session.user
      );

      const { oldUrl } = await updateEssayDetails({
        db: ctx.prisma,
        actor: websiteActor(ctx.session),
        ...input,
      });
      revalidateEssays(oldUrl, input.details.url);
    }),
  deletePage: protectedProcedure
    .input(z.string())
    .mutation(async ({ ctx, input }) => {
      await ctx.logger.info(`DeletePage: ${input}`, ctx.session.user);

      const { url } = await deleteEssay({
        db: ctx.prisma,
        actor: websiteActor(ctx.session),
        pageId: input,
      });
      revalidateEssays(url);
    }),
});
