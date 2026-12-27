import { type Metadata, type NextPage } from 'next';
import { EditTabs } from '../edit-tabs';
import { requireAuth } from '~/utils/components/page/protected-routes-hoc';

export const metadata: Metadata = { title: 'Edit timelines' };

const EditTimelinesPage: NextPage = requireAuth(({ viewer }) => {
  return <EditTabs tab="timeline" viewer={viewer} />;
});

export default EditTimelinesPage;
