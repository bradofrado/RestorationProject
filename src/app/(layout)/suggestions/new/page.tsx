import { type Metadata, type NextPage } from 'next';
import { requireAuth } from '~/utils/components/page/protected-routes-hoc';
import { SuggestForm } from '~/utils/components/suggestions/suggest-form';

export const metadata: Metadata = { title: 'Suggest an event' };

const SuggestPage: NextPage = requireAuth(() => (
  <div className="mx-auto w-full max-w-6xl px-4 py-10">
    <SuggestForm />
  </div>
));

export default SuggestPage;
