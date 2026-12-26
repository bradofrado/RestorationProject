import { getServerAuthSession } from '~/server/auth';
import { SiteNav } from './site-nav';

/** The dark version sits on the ink band of the home page */
export const SiteHeader = async ({ dark = false }: { dark?: boolean }) => {
  const session = await getServerAuthSession();

  return <SiteNav dark={dark} isSignedIn={!!session?.user} />;
};
