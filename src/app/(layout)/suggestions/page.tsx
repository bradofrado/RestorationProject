import { type Metadata, type NextPage } from 'next';
import { requireAuth } from '~/utils/components/page/protected-routes-hoc';
import { MySuggestions } from '~/utils/components/suggestions/my-suggestions';

export const metadata: Metadata = { title: 'My suggestions' };

const SuggestionsPage: NextPage = requireAuth(() => (
  <div className="mx-auto w-full max-w-3xl px-4 py-10">
    <MySuggestions />
  </div>
));

export default SuggestionsPage;
