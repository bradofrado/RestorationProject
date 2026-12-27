import Link from 'next/link';
import { CONTRIBUTE_URL } from '~/utils/types/contribute';
import { Band } from '../public/band';

export const SiteFooter = () => (
  <footer>
    <Band className="bg-ink py-10 text-white">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-x-12 gap-y-4 border-b border-band-line pb-8">
        <p className="text-lg leading-normal">
          Know a source we are missing? Add it from Claude or ChatGPT.
        </p>
        <Link
          href={CONTRIBUTE_URL}
          className="inline-flex min-h-[44px] items-center border border-white px-4 font-medium hover:bg-white hover:text-ink"
        >
          How to contribute
        </Link>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-12 gap-y-4">
        <p className="font-serif text-xl">Witnesses of the Restoration</p>
        <p className="text-[15px] leading-normal text-band-muted">
          A timeline and essays built from primary accounts, for individual
          study.
        </p>
      </div>
    </Band>
  </footer>
);
