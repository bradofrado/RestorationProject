import { type Metadata, type NextPage } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { getViewer } from '~/server/auth';
import { getCategories } from '~/server/dao/categoriesDAO';
import { findEssay } from '~/server/dao/essayDAO';
import { getPages } from '~/server/dao/pageDAO';
import { prisma } from '~/server/db';
import { websiteActor } from '~/server/services/actor';
import { RenderDocument } from '~/utils/components/event-page/render-document';
import { RenderPage } from '~/utils/components/event-page/render-page';

interface EssayPageProps {
  params: Promise<{ pageId: string }>;
  searchParams: Promise<{ preview?: string | string[] }>;
}

const loadEssay = cache(async (url: string, isPreview: boolean) => {
  const user = await getViewer();
  const viewer = user && websiteActor(user);
  return (
    (await findEssay({ db: prisma, url, viewer, isPreview })) ?? notFound()
  );
});

const loadFromProps = async ({ params, searchParams }: EssayPageProps) =>
  loadEssay((await params).pageId, (await searchParams).preview !== undefined);

export const generateMetadata = async (
  props: EssayPageProps
): Promise<Metadata> => {
  const { title, description } = (await loadFromProps(props)).page;
  return { title, description };
};

const EssayPage: NextPage<EssayPageProps> = async (props) => {
  const [{ page, isDraft, blocks, oldPage }, categories] = await Promise.all([
    loadFromProps(props),
    getCategories(prisma),
  ]);

  return (
    <>
      {isDraft && (
        <p role="status" className="bg-tint px-gutter py-3 text-center text-sm">
          This is a draft. Readers cannot see it.
        </p>
      )}
      {blocks ? (
        <RenderDocument page={page} blocks={blocks} categories={categories} />
      ) : (
        <RenderPage page={oldPage} categories={categories} />
      )}
    </>
  );
};

export const generateStaticParams = async () => {
  const pages = await getPages({ db: prisma, isPublished: true });

  return pages.map((page) => ({
    pageId: page.url,
  }));
};

export default EssayPage;
