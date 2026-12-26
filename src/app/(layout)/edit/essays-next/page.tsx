import { type Metadata, type NextPage } from 'next';
import { Suspense } from 'react';
import { EssayDrafts } from '~/utils/components/essay-editor/essay-drafts';
import { requireRole } from '~/utils/components/page/protected-routes-hoc';

export const metadata: Metadata = { title: 'New essay editor' };

const EditEssaysNextPage: NextPage = requireRole('edit')(() => (
  <Suspense>
    <EssayDrafts />
  </Suspense>
));

export default EditEssaysNextPage;
