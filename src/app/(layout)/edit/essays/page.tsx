import { type Metadata, type NextPage } from 'next';
import { redirect } from 'next/navigation';
import { getServerAuthSession } from '~/server/auth';
import { canEdit } from '~/utils/can-edit';
import { EssayDraftPage } from '~/utils/components/essay-editor/essay-drafts';
import { EditTabs } from '../edit-tabs';

export const metadata: Metadata = { title: 'Edit essays' };

interface EditEssaysPageProps {
  searchParams: Promise<{ id?: string | string[] }>;
}

const EditEssaysPage: NextPage<EditEssaysPageProps> = async ({
  searchParams,
}) => {
  const session = await getServerAuthSession();
  if (!session?.user) redirect('/login');
  if (!canEdit(session)) redirect('/');

  const { id } = await searchParams;
  return typeof id === 'string' ? (
    <EssayDraftPage key={id} pageId={id} />
  ) : (
    <EditTabs tab="page" />
  );
};

export default EditEssaysPage;
