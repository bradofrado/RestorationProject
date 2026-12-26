import {
  type ComponentSettings,
  type EventPage,
  type PrismaComponentSettings,
  type PrismaPage,
} from '~/utils/types/page';
import { exclude } from '~/utils/utils';
import { type Db } from '../db';
import { TRPCError } from '@trpc/server';

export const prismaToPage = (prismaPage: PrismaPage): EventPage => {
  const page = exclude(prismaPage, 'isDeleted');

  page.settings = page.settings
    .filter((x) => !x.isDeleted)
    .sort((a, b) => a.order - b.order);

  return page as EventPage;
};

export const prismaToComponent = (
  prismaComponent: PrismaComponentSettings
): ComponentSettings => {
  return exclude(prismaComponent, 'isDeleted') as ComponentSettings;
};

/** Pass `isPublished: true` unless the person is allowed to edit */
export const findPage = async ({
  input,
  db,
  isPublished,
}: {
  input: string;
  db: Db;
  isPublished: true | undefined;
}) => {
  const prismaPage = await db.page.findFirst({
    where: {
      url: input,
      isDeleted: false,
      isPublished,
    },

    include: { settings: { include: { data: true } } },
  });

  return prismaPage && prismaToPage(prismaPage);
};

export const getPage = async (props: Parameters<typeof findPage>[0]) => {
  const page = await findPage(props);
  if (page == null) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: `Invalid input: ${props.input}`,
    });
  }

  return page;
};

export const getPages = async ({
  db,
  isPublished,
}: {
  db: Db;
  isPublished?: boolean;
}) => {
  const pages = await db.page.findMany({
    include: { settings: { include: { data: true } } },
    where: {
      isDeleted: false,
      isPublished,
    },
  });

  return pages.map((page) => prismaToPage(page));
};
