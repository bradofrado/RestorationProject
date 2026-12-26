import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import {
  createTRPCRouter,
  editableProcedure,
  publicProcedure,
} from '~/server/api/trpc';
import {
  createEssay,
  getEssayDraft,
  publishEssay,
  saveEssayDraft,
  unpublishEssay,
  updateEssayDetails,
} from '~/server/dao/essayDAO';
import { getPages } from '~/server/dao/pageDAO';
import { type Db } from '~/server/db';
import { canEdit } from '~/utils/can-edit';
import { essayDetailsSchema } from '~/utils/essay-document/details';
import { essayDraftSchema } from '~/utils/essay-document/schema';
import { getPageUrl } from '~/utils/get-page-url';

/** Every page that shows these essays, or lists the essays */
const revalidateEssays = (...urls: string[]) =>
  new Set(['/', '/essays', '/timeline', ...urls.map(getPageUrl)]).forEach(
    (path) => revalidatePath(path)
  );

const deletePage = async ({ input, db }: { input: string; db: Db }) => {
  return await db.page.update({
    data: {
      isDeleted: true,
    },
    where: {
      id: input,
    },
    select: { url: true },
  });
};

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
  saveEssayDraft: editableProcedure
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

      return await saveEssayDraft({ db: ctx.prisma, ...input });
    }),
  publishEssay: editableProcedure
    .input(z.object({ pageId: z.string(), revision: z.number().int() }))
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info(
        `PublishEssay: ${JSON.stringify(input)}`,
        ctx.session.user
      );

      const { url } = await publishEssay({ db: ctx.prisma, ...input });
      revalidateEssays(url);
    }),
  unpublishEssay: editableProcedure
    .input(z.string())
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info(`UnpublishEssay: ${input}`, ctx.session.user);

      const { url } = await unpublishEssay({ db: ctx.prisma, pageId: input });
      revalidateEssays(url);
    }),
  createEssay: editableProcedure
    .input(essayDetailsSchema)
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info(
        `CreateEssay: ${JSON.stringify(input)}`,
        ctx.session.user
      );

      return await createEssay({ db: ctx.prisma, details: input });
    }),
  updateEssayDetails: editableProcedure
    .input(z.object({ pageId: z.string(), details: essayDetailsSchema }))
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info(
        `UpdateEssayDetails: ${JSON.stringify(input)}`,
        ctx.session.user
      );

      const { oldUrl } = await updateEssayDetails({
        db: ctx.prisma,
        ...input,
      });
      revalidateEssays(oldUrl, input.details.url);
    }),
  deletePage: editableProcedure
    .input(z.string())
    .mutation(async ({ ctx, input }) => {
      await ctx.logger.info(`DeletePage: ${input}`, ctx.session.user);

      const { url } = await deletePage({ input, db: ctx.prisma });
      revalidateEssays(url);
    }),
});
