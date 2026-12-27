import { type PropsWithChildren } from 'react';

/** A grey shape in the place of something that is still loading */
export const Skeleton = ({ className = '' }: { className?: string }) => (
  <span
    aria-hidden="true"
    className={`block animate-pulse rounded bg-track motion-reduce:animate-none ${className}`}
  />
);

/** Says that something is loading to people who cannot see the shapes */
export const SkeletonGroup = ({
  className = '',
  children,
}: PropsWithChildren<{ className?: string }>) => (
  <div role="status" className={className}>
    <span className="sr-only">Loading</span>
    {children}
  </div>
);

interface ListSkeletonProps {
  rows?: number;
  /** In each row */
  lines?: 1 | 2 | 3;
  className?: string;
}

const LINE_WIDTHS = ['w-2/5', 'w-4/5', 'w-3/5'];

export const ListSkeleton = ({
  rows = 4,
  lines = 2,
  className = '',
}: ListSkeletonProps) => (
  <SkeletonGroup className={`divide-y divide-rule ${className}`}>
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className="flex flex-col gap-2.5 py-4">
        {LINE_WIDTHS.slice(0, lines).map((width) => (
          <Skeleton key={width} className={`h-4 ${width}`} />
        ))}
      </div>
    ))}
  </SkeletonGroup>
);

const TextLines = () => (
  <>
    {['w-1/2 h-8', 'w-full h-4', 'w-full h-4', 'w-4/5 h-4', 'w-full h-4'].map(
      (size, i) => (
        <Skeleton key={i} className={size} />
      )
    )}
  </>
);

/** For the text of an essay */
export const TextSkeleton = () => (
  <SkeletonGroup className="flex flex-col gap-4 py-6">
    <TextLines />
  </SkeletonGroup>
);

/** For the page where someone edits an essay */
export const DraftSkeleton = () => (
  <SkeletonGroup className="flex flex-col gap-4">
    <Skeleton className="h-9 w-3/5" />
    <Skeleton className="h-11 w-full" />
    <Skeleton className="h-11 w-full" />
    <Skeleton className="mb-6 h-9 w-full" />
    <TextLines />
  </SkeletonGroup>
);
