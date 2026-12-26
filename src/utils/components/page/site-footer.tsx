import Link from 'next/link';
import { getServerAuthSession } from '~/server/auth';
import { Band } from '../public/band';

export const SiteFooter = async () => {
  const session = await getServerAuthSession();

  return (
    <footer>
      <Band className="bg-ink py-10 text-white">
        <div className="flex flex-wrap items-center justify-between gap-x-12 gap-y-4">
          <p className="font-serif text-xl">Witnesses of the Restoration</p>
          <div className="flex flex-wrap items-center gap-x-8 gap-y-2 text-[15px] leading-normal">
            <p className="text-band-muted">
              A timeline and essays built from primary accounts, for individual
              study.
            </p>
            <Link
              href={session?.user ? '/profile' : '/login'}
              className="inline-flex min-h-[44px] items-center font-medium underline underline-offset-4"
            >
              {session?.user ? 'Profile' : 'Sign in'}
            </Link>
          </div>
        </div>
      </Band>
    </footer>
  );
};
