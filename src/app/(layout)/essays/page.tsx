import { type Metadata, type NextPage } from 'next';
import { getPages } from '~/server/dao/pageDAO';
import { prisma } from '~/server/db';
import { Band, PageTitle } from '~/utils/components/public/band';
import { EssayList } from '~/utils/components/public/essay-list';

export const metadata: Metadata = { title: 'Essays' };

const EssaysPage: NextPage = async () => {
  const pages = await getPages({ db: prisma, isPublished: true });
  return (
    <>
      <Band className="bg-ink py-14 text-white">
        <PageTitle>Essays</PageTitle>
      </Band>
      <Band className="pb-[88px] pt-5">
        <EssayList pages={pages} />
      </Band>
    </>
  );
};

export default EssaysPage;
