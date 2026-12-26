import { type Metadata, type NextPage } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { getServerAuthSession } from '~/server/auth';
import { getCategories } from '~/server/dao/categoriesDAO';
import { findPage, getPages } from '~/server/dao/pageDAO';
import { prisma } from '~/server/db';
import { canEdit } from '~/utils/can-edit';
import { RenderPage } from '~/utils/components/event-page/render-page';

interface EssayPageProps {
  params: Promise<{ pageId: string }>;
}

/** Editors can also open an essay that is not published, to preview it */
const loadPage = cache(async (pageId: string) => {
  const session = await getServerAuthSession();
  const page = await findPage({
    db: prisma,
    input: pageId,
    isPublished: canEdit(session) ? undefined : true,
  });
  return page ?? notFound();
});

export const generateMetadata = async ({
  params,
}: EssayPageProps): Promise<Metadata> => {
  const { title, description } = await loadPage((await params).pageId);
  return { title, description };
};

const EssayPage: NextPage<EssayPageProps> = async ({ params }) => {
  const [page, categories] = await Promise.all([
    loadPage((await params).pageId),
    getCategories(prisma),
  ]);

  return <RenderPage page={page} categories={categories} />;
};

export const generateStaticParams = async () => {
  const pages = await getPages({ db: prisma, isPublished: true });

  return pages.map((page) => ({
    pageId: page.url,
  }));
};

export default EssayPage;
