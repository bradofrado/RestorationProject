import { TRPCError } from '@trpc/server';
import { getImages } from '~/server/dao/image';
import { websiteActor } from '~/server/services/actor';
import { canEditAnyEssay } from '~/server/services/essay-access';
import { createTRPCRouter, protectedProcedure } from '../trpc';

export const imageRouter = createTRPCRouter({
  getImages: protectedProcedure.query(async ({ ctx }) => {
    if (!(await canEditAnyEssay(ctx.prisma, websiteActor(ctx.viewer)))) {
      throw new TRPCError({
        code: 'FORBIDDEN',
        message: 'Only people who can edit an essay can see the images',
      });
    }
    const result = await getImages();

    return result.blobs.map((blob) => blob.url);
  }),
});
