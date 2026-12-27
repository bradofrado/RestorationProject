import { type Metadata, type NextPage } from 'next';
import { redirect } from 'next/navigation';
import { getViewer } from '~/server/auth';
import { EditTabs } from '../edit-tabs';

export const metadata: Metadata = { title: 'Review' };

const ReviewPage: NextPage = async () => {
  const viewer = await getViewer();
  if (!viewer) redirect('/login');
  if (viewer.role !== 'admin') redirect('/');

  return <EditTabs tab="review" viewer={viewer} />;
};

export default ReviewPage;
