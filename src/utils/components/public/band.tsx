import { type PropsWithChildren } from 'react';

type BandProps = PropsWithChildren<{ className?: string }>;

/** Centers content in a band that runs the full width of the window */
export const Band = ({ className = '', children }: BandProps) => (
  <div className={`px-gutter ${className}`}>
    <div className="mx-auto max-w-page">{children}</div>
  </div>
);

export const PageTitle = ({ className = '', children }: BandProps) => (
  <h1
    className={`text-balance font-serif text-[clamp(38px,5vw,60px)] leading-[1.1] ${className}`}
  >
    {children}
  </h1>
);
