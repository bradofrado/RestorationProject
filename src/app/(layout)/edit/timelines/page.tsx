import { type Metadata, type NextPage } from 'next';
import { EditTabs } from '../edit-tabs';
import { requireAuth } from '~/utils/components/page/protected-routes-hoc';

export const metadata: Metadata = { title: 'Edit timelines' };

const EditTimelinesPage: NextPage = requireAuth(() => {
  return <EditTabs tab="timeline" />;
});

export default EditTimelinesPage;
