'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const navItems = [
  { label: 'Timeline', href: '/timeline' },
  { label: 'Essays', href: '/essays' },
  { label: 'Sources', href: '/sources' },
];

/** The dark version sits on the ink band of the home page */
export const SiteHeader = ({ dark = false }: { dark?: boolean }) => {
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
        <nav aria-label="Main" className="flex gap-7">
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
        </nav>
      </div>
    </header>
  );
};
