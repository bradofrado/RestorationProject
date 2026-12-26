import { type Metadata, type NextPage } from 'next';
import { redirect } from 'next/navigation';
import { getViewer } from '~/server/auth';
import { EditTabs } from '../edit-tabs';

export const metadata: Metadata = { title: 'People' };

const PeoplePage: NextPage = async () => {
  const viewer = await getViewer();
  if (!viewer) redirect('/login');
  if (viewer.role !== 'admin') redirect('/');

  return <EditTabs tab="people" viewer={viewer} />;
};

export default PeoplePage;
