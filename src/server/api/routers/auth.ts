import { createTRPCRouter, publicProcedure } from '~/server/api/trpc';
import { type User, signupSchema } from '~/utils/types/auth';
import { signup } from '~/server/dao/authDAO';

export const authRouter = createTRPCRouter({
  signup: publicProcedure
    .input(signupSchema)
    .mutation(async ({ input, ctx }): Promise<User> => {
      // Never log the input, because it holds the password
      await ctx.logger.info('Signup');
      return await signup({ input, db: ctx.prisma });
    }),
});
