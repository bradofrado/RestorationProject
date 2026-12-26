import { type Metadata, type NextPage } from 'next';
import { getCategories } from '~/server/dao/categoriesDAO';
import { getPages } from '~/server/dao/pageDAO';
import { prisma } from '~/server/db';
import { TimelineView } from '~/utils/components/Timeline/timeline-view';
import { getEvents, getTopics } from '~/utils/get-events';

export const metadata: Metadata = { title: 'Timeline' };

const Timeline: NextPage = async () => {
  const [categories, pages] = await Promise.all([
    getCategories(prisma),
    getPages({ db: prisma, isPublished: true }),
  ]);
  const events = getEvents(categories);

  return (
    <TimelineView
      events={events}
      topics={getTopics(categories, events)}
      essays={pages.map(({ id, title, url }) => ({ id, title, url }))}
    />
  );
};

export default Timeline;
