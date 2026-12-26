import { Band } from '../public/band';

export const SiteFooter = () => (
  <footer>
    <Band className="bg-ink py-10 text-white">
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
