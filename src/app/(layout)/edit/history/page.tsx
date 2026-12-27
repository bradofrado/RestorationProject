import { type Metadata, type NextPage } from 'next';
import { redirect } from 'next/navigation';
import { getViewer } from '~/server/auth';
import { canOpenEditPages } from '~/server/services/essay-access';
import { historyFilterSchema } from '~/utils/types/history';
import { EditTabs } from '../edit-tabs';

export const metadata: Metadata = { title: 'History' };

interface HistoryPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const HistoryPage: NextPage<HistoryPageProps> = async ({ searchParams }) => {
  const viewer = await getViewer();
  if (!viewer) redirect('/login');
  if (!(await canOpenEditPages(viewer))) redirect('/');

  const filter = historyFilterSchema.safeParse(await searchParams);
  return <EditTabs tab="history" viewer={viewer} filter={filter.data} />;
};

export default HistoryPage;
