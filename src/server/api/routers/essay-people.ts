import { z } from 'zod';
import { getViewerEmails } from '~/server/auth';
import { websiteActor } from '~/server/services/actor';
import {
  acceptEssayInvite,
  changeEssayRole,
  createEssayInvite,
  listEssayPeople,
  removeEssayMember,
  revokeEssayInvite,
} from '~/server/services/essay-members';
import { ESSAY_ROLES, INVITE_ROLES } from '~/utils/essay-access';
import { createTRPCRouter, protectedProcedure } from '../trpc';

const member = z.object({ pageId: z.string(), userId: z.string() });

// The services check who may do this, and log it without emails or tokens
export const essayPeopleRouter = createTRPCRouter({
  list: protectedProcedure.input(z.string()).query(({ input, ctx }) =>
    listEssayPeople({
      db: ctx.prisma,
      actor: websiteActor(ctx.viewer),
      pageId: input,
    })
  ),
  invite: protectedProcedure
    .input(
      z.object({
        pageId: z.string(),
        email: z.string().trim().max(320).email('Enter an email address'),
        role: z.enum(INVITE_ROLES),
      })
    )
    .mutation(({ input, ctx }) =>
      createEssayInvite({
        db: ctx.prisma,
        actor: websiteActor(ctx.viewer),
        ...input,
      })
    ),
  revokeInvite: protectedProcedure
    .input(z.object({ pageId: z.string(), inviteId: z.string() }))
    .mutation(({ input, ctx }) =>
      revokeEssayInvite({
        db: ctx.prisma,
        actor: websiteActor(ctx.viewer),
        ...input,
      })
    ),
  changeRole: protectedProcedure
    .input(member.extend({ role: z.enum(ESSAY_ROLES) }))
    .mutation(({ input, ctx }) =>
      changeEssayRole({
        db: ctx.prisma,
        actor: websiteActor(ctx.viewer),
        ...input,
      })
    ),
  remove: protectedProcedure.input(member).mutation(({ input, ctx }) =>
    removeEssayMember({
      db: ctx.prisma,
      actor: websiteActor(ctx.viewer),
      ...input,
    })
  ),
  acceptInvite: protectedProcedure
    .input(z.string().max(200))
    .mutation(async ({ input, ctx }) =>
      acceptEssayInvite({
        db: ctx.prisma,
        actor: websiteActor(ctx.viewer),
        token: input,
        verifiedEmails: await getViewerEmails(),
      })
    ),
});
