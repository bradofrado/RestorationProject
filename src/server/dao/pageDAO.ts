import { type Prisma } from '@prisma/client';
import {
  type ComponentSettings,
  type EventPage,
  type PrismaComponentSettings,
  type PrismaPage,
} from '~/utils/types/page';
import { exclude } from '~/utils/utils';
import { type Db } from '../db';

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

export const getPages = async ({
  db,
  isPublished,
  where,
}: {
  db: Db;
  isPublished?: boolean;
  /** Such as only the essays that someone can see */
  where?: Prisma.PageWhereInput;
}) => {
  const pages = await db.page.findMany({
    include: { settings: { include: { data: true } } },
    where: {
      isDeleted: false,
      isPublished,
      AND: where,
    },
  });

  return pages.map((page) => prismaToPage(page));
};
