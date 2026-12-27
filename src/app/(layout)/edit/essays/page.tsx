import { type Metadata, type NextPage } from 'next';
import { redirect } from 'next/navigation';
import { getViewer } from '~/server/auth';
import { canOpenEditPages } from '~/server/services/essay-access';
import { EssayDraftPage } from '~/utils/components/essay-editor/essay-drafts';
import { EditTabs } from '../edit-tabs';

export const metadata: Metadata = { title: 'Edit essays' };

interface EditEssaysPageProps {
  searchParams: Promise<{ id?: string | string[] }>;
}

const EditEssaysPage: NextPage<EditEssaysPageProps> = async ({
  searchParams,
}) => {
  const viewer = await getViewer();
  if (!viewer) redirect('/login');
  if (!(await canOpenEditPages(viewer))) redirect('/');

  const { id } = await searchParams;
  return typeof id === 'string' ? (
    <EssayDraftPage key={id} pageId={id} />
  ) : (
    <EditTabs tab="page" viewer={viewer} />
  );
};

export default EditEssaysPage;
