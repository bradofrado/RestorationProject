import { type Prisma } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import {
  createTRPCRouter,
  editableProcedure,
  publicProcedure,
} from '~/server/api/trpc';
import { getEssayDraft } from '~/server/dao/essayDAO';
import {
  getPage,
  getPages,
  prismaToComponent,
  prismaToPage,
} from '~/server/dao/pageDAO';
import { type Db } from '~/server/db';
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
import { getPageUrl } from '~/utils/get-page-url';
import {
  type EventPage,
  PageSchema,
  ComponentSettingsSchema,
} from '~/utils/types/page';

/** Every page that shows these essays, or lists the essays */
const revalidateEssays = (...urls: string[]) =>
  new Set(['/', '/essays', '/timeline', ...urls.map(getPageUrl)]).forEach(
    (path) => revalidatePath(path)
  );

const createPage = async ({ input, db }: { input: EventPage; db: Db }) => {
  const page = await db.page.create({
    data: {
      id: input.id || undefined,
      title: input.title,
      description: input.description,
      url: input.url,
      settings: {
        create: input.settings.map((x) => {
          const setting: Prisma.ComponentSettingsCreateWithoutPageInput = {
            component: x.component,
            order: x.order,
          };
          if (x.data) {
            setting.data = {
              create: {
                content: x.data.content,
                properties: x.data.properties,
              },
            };
          }

          return setting;
        }),
      },
      isPublished: input.isPublished,
    },
    include: {
      settings: { include: { data: true } },
    },
  });

  return prismaToPage(page);
};

export const pageRouter = createTRPCRouter({
  getPages: publicProcedure.query(async ({ ctx }) => {
    await ctx.logger.info('GetPages', ctx.session?.user);

    return await getPages({
      db: ctx.prisma,
      isPublished: canEdit(ctx.session) ? undefined : true,
    });
  }),
  getPage: publicProcedure.input(z.string()).query(async ({ input, ctx }) => {
    await ctx.logger.info(`GetPage ${input}`, ctx.session?.user);

    return await getPage({
      input,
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

      return await saveEssayDraft({
        db: ctx.prisma,
        actor: websiteActor(ctx.session),
        ...input,
      });
    }),
  publishEssay: editableProcedure
    .input(z.object({ pageId: z.string(), revision: z.number().int() }))
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info(
        `PublishEssay: ${JSON.stringify(input)}`,
        ctx.session.user
      );

      const { url } = await publishEssay({
        db: ctx.prisma,
        actor: websiteActor(ctx.session),
        ...input,
      });
      revalidateEssays(url);
    }),
  unpublishEssay: editableProcedure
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
  createEssay: editableProcedure
    .input(essayDetailsSchema)
    .mutation(async ({ input, ctx }) => {
      await ctx.logger.info(
        `CreateEssay: ${JSON.stringify(input)}`,
        ctx.session.user
      );

      return await createEssay({
        db: ctx.prisma,
        actor: websiteActor(ctx.session),
        details: input,
      });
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
        actor: websiteActor(ctx.session),
        ...input,
      });
      revalidateEssays(oldUrl, input.details.url);
    }),
  createPage: editableProcedure
    .input(PageSchema)
    .mutation(async ({ ctx, input }) => {
      input.id = ''; //autogenerate an id

      await ctx.logger.info(
        `CreatePage: ${JSON.stringify(input)}`,
        ctx.session.user
      );

      return await createPage({ input, db: ctx.prisma });
    }),
  deletePage: editableProcedure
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
  updatePage: editableProcedure
    .input(PageSchema)
    .mutation(async ({ ctx, input }) => {
      await ctx.logger.info(
        `UpdatePage: ${JSON.stringify(input)}`,
        ctx.session.user
      );

      const page = await ctx.prisma.page.update({
        data: {
          title: input.title,
          description: input.description,
          url: input.url,
          isPublished: input.isPublished,
        },
        include: {
          settings: { include: { data: true } },
        },
        where: {
          id: input.id,
        },
      });

      return prismaToPage(page);
    }),
  createSetting: editableProcedure
    .input(ComponentSettingsSchema)
    .mutation(async ({ ctx, input }) => {
      await ctx.logger.info(
        `CreateSetting: ${JSON.stringify(input)}`,
        ctx.session.user
      );

      const setting = await ctx.prisma.componentSettings.create({
        data: {
          data: { create: input.data },
          component: input.component,
          order: input.order,
          page: {
            connect: { id: input.pageId },
          },
        },
        include: {
          data: true,
        },
      });

      return prismaToComponent(setting);
    }),
  updateSetting: editableProcedure
    .input(ComponentSettingsSchema)
    .mutation(async ({ ctx, input }) => {
      await ctx.logger.info(
        `UpdateSetting: ${JSON.stringify(input)}`,
        ctx.session.user
      );

      const setting = await ctx.prisma.componentSettings.update({
        data: {
          data: { update: input.data },
          component: input.component,
          order: input.order,
          page: {
            connect: { id: input.pageId },
          },
        },
        include: {
          data: true,
        },
        where: {
          id: input.id,
        },
      });

      return prismaToComponent(setting);
    }),
  updateSettingOrder: editableProcedure
    .input(z.array(z.object({ id: z.number(), order: z.number() })))
    .mutation(async ({ ctx, input }) => {
      await ctx.logger.info(
        `UpdateSettingOrder: ${JSON.stringify(input)}`,
        ctx.session.user
      );

      for (const inputItem of input) {
        if (inputItem.id < 0) continue;
        await ctx.prisma.componentSettings.update({
          data: {
            order: inputItem.order,
          },
          where: {
            id: inputItem.id,
          },
        });
      }
    }),
  deleteSetting: editableProcedure
    .input(z.number())
    .mutation(async ({ ctx, input }) => {
      await ctx.logger.info(`DeleteSetting: ${input}`, ctx.session.user);

      await ctx.prisma.componentSettings.update({
        data: {
          isDeleted: true,
        },
        where: {
          id: input,
        },
      });
    }),
});
