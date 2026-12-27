import { getAccount } from '~/server/auth';
import { RefusalNotice } from '../auth/refusal-notice';
import { SiteNav } from './site-nav';

/** The dark version sits on the ink band of the home page */
export const SiteHeader = async ({ dark = false }: { dark?: boolean }) => {
  const { user, refusal } = await getAccount();

  return (
    <>
      {refusal && <RefusalNotice message={refusal} />}
      <SiteNav dark={dark} isSignedIn={!!user} />
    </>
  );
};
