import { revalidatePath } from 'next/cache';
import { getPageUrl } from '~/utils/get-page-url';
import { type Db } from './db';

const revalidate = (paths: string[]) =>
  new Set(paths).forEach((path) => revalidatePath(path));

/** Every page that shows these essays, or lists the essays */
export const revalidateEssays = (...urls: string[]) =>
  revalidate(['/', '/essays', '/timeline', ...urls.map(getPageUrl)]);

/** Every page that shows events or topics, which any essay can do */
export const revalidateEvents = async (db: Db) => {
  const essays = await db.page.findMany({
    where: { isPublished: true, isDeleted: false },
    select: { url: true },
  });
  revalidate([
    '/',
    '/timeline',
    '/sources',
    '/map',
    ...essays.map(({ url }) => getPageUrl(url)),
  ]);
};
