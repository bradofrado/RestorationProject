'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const navItems = [
  { label: 'Timeline', href: '/timeline' },
  { label: 'Essays', href: '/essays' },
  { label: 'Sources', href: '/sources' },
];

interface SiteNavProps {
  dark: boolean;
  isSignedIn: boolean;
}

export const SiteNav = ({ dark, isSignedIn }: SiteNavProps) => {
  const pathname = usePathname();

  return (
    <header
      className={`px-gutter py-3.5 ${
        dark ? 'text-white' : 'border-b border-rule'
      }`}
    >
      <div className="mx-auto flex max-w-page flex-wrap items-center justify-between gap-x-8">
        <Link href="/" className="py-2.5 font-serif text-xl leading-[1.3]">
          Witnesses of the Restoration
        </Link>
        <nav
          aria-label="Main"
          className="flex w-full items-center gap-1.5 min-[380px]:gap-7 sm:w-auto"
        >
          {navItems.map(({ label, href }) => {
            const isCurrent =
              pathname === href || !!pathname?.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                aria-current={isCurrent ? 'page' : undefined}
                className={`border-b-2 pb-2 pt-3 font-medium hover:border-current ${
                  isCurrent ? 'border-red' : 'border-transparent'
                }`}
              >
                {label}
              </Link>
            );
          })}
          <Link
            href={isSignedIn ? '/profile' : '/login'}
            className={`ml-auto inline-flex min-h-[44px] items-center whitespace-nowrap border px-3 font-medium sm:px-4 ${
              dark
                ? 'border-white hover:bg-white hover:text-ink'
                : 'border-ink hover:bg-tint'
            }`}
          >
            {isSignedIn ? 'Profile' : 'Sign in'}
          </Link>
        </nav>
      </div>
    </header>
  );
};
