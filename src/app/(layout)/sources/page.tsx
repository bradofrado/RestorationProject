import { type Metadata, type NextPage } from 'next';
import { getCategories } from '~/server/dao/categoriesDAO';
import { prisma } from '~/server/db';
import { SourcesView } from '~/utils/components/sources/sources-view';
import { getEvents } from '~/utils/get-events';
import { groupSources } from '~/utils/sources';

export const metadata: Metadata = { title: 'Sources' };

const SourcesPage: NextPage = async () => {
  const events = getEvents(await getCategories(prisma));

  return (
    <SourcesView
      {...groupSources(events)}
      events={Object.fromEntries(
        events.map(({ id, date, text }) => [id, { date, text }])
      )}
    />
  );
};

export default SourcesPage;
