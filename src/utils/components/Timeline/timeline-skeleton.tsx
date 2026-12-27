import { Skeleton, SkeletonGroup } from '../base/skeleton';
import { Band } from '../public/band';

/** The same size as an event with a short text and one source */
const EventSkeletons = ({ count }: { count: number }) => (
  <>
    {Array.from({ length: count }, (_, i) => (
      <div
        key={i}
        className="flex flex-wrap gap-x-10 gap-y-2 border-t border-rule py-[26px]"
      >
        <div className="flex flex-[1_1_170px] flex-col gap-2.5">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-4 w-24" />
        </div>
        <div className="flex min-w-0 flex-[999_1_300px] flex-col gap-3.5">
          <Skeleton className="h-5 w-full max-w-[620px]" />
          <Skeleton className="h-5 w-3/5" />
          <Skeleton className="h-4 w-2/5" />
        </div>
      </div>
    ))}
  </>
);

/** Below the first events, until the others are there */
export const TimelineEventsSkeleton = () => (
  <SkeletonGroup>
    <EventSkeletons count={4} />
  </SkeletonGroup>
);

/** Shown right away when someone goes to the timeline */
export const TimelineSkeleton = () => (
  <SkeletonGroup>
    <Band className="bg-ink pb-5 pt-8 text-white">
      <h1 className="font-serif text-[34px] leading-[1.15]">Timeline</h1>
      <div className="mt-5 h-[148px] border-b border-band-line" />
    </Band>
    <Band className="pb-[72px] pt-9">
      <div className="flex flex-wrap gap-x-[72px] gap-y-8">
        <div className="min-w-0 flex-[1_1_220px]">
          <Skeleton className="mb-4 h-5 w-20" />
          <div className="grid grid-cols-2 gap-x-1.5 gap-y-0.5 md:grid-cols-1">
            {Array.from({ length: 10 }, (_, i) => (
              <div key={i} className="flex min-h-[44px] items-center px-3">
                <Skeleton className="h-4 w-full" />
              </div>
            ))}
          </div>
        </div>
        <div className="min-w-0 flex-[999_1_min(560px,100%)]">
          <Skeleton className="mb-6 h-12 w-32" />
          <EventSkeletons count={4} />
        </div>
      </div>
    </Band>
  </SkeletonGroup>
);
