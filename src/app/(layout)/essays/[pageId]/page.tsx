import { type Metadata, type NextPage } from 'next';
import { cache } from 'react';
import { getCategories } from '~/server/dao/categoriesDAO';
import { getPage, getPages } from '~/server/dao/pageDAO';
import { prisma } from '~/server/db';
import { RenderPage } from '~/utils/components/event-page/render-page';

interface EssayPageProps {
  params: Promise<{ pageId: string }>;
}

const loadPage = cache((pageId: string) =>
  getPage({ db: prisma, input: pageId })
);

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
