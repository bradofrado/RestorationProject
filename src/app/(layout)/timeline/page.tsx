import { type Metadata, type NextPage } from 'next';
import { headers } from 'next/headers';
import { Suspense } from 'react';
import {
  getTimelineEvents,
  getTimelineOverview,
} from '~/server/dao/timelineDAO';
import { prisma } from '~/server/db';
import { TimelineEvents } from '~/utils/components/Timeline/timeline-events';
import {
  TimelineEventsSkeleton,
  TimelineSkeleton,
} from '~/utils/components/Timeline/timeline-skeleton';
import { QueryStateProvider } from '~/utils/components/hooks/query-state';
import { TimelineView } from '~/utils/components/Timeline/timeline-view';
import { type PublicEvent } from '~/utils/events';
import { getOpening } from '~/utils/timeline-opening';

export const metadata: Metadata = { title: 'Timeline' };

/** Enough to fill the screen. The others are streamed. */
const FIRST_EVENTS = 10;

const AllEvents = async ({ events }: { events: Promise<PublicEvent[]> }) => (
  <TimelineEvents events={await events} />
);

interface TimelineProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const Timeline = async ({ searchParams }: TimelineProps) => {
  const [{ year, topic, event }, overview] = await Promise.all([
    searchParams,
    getTimelineOverview(prisma),
  ]);
  const { entries, topics } = overview;
  const { inTopic, startId } = getOpening(entries, topics, {
    year: year === 'later' ? year : Number(year),
    topic: Number(topic),
    event: Number(event),
  });
  const start = Math.max(
    inTopic.findIndex(({ id }) => id === startId),
    0
  );
  const firstEntries = inTopic.slice(start, start + FIRST_EVENTS);

  const all = getTimelineEvents(prisma, overview, entries);
  // `AllEvents` reports an error, which can come before it starts to wait
  all.catch(() => undefined);
  const first = await getTimelineEvents(prisma, overview, firstEntries);

  return (
    <QueryStateProvider>
      <TimelineView {...overview}>
        <Suspense
          fallback={
            <>
              <TimelineEvents events={first} isPartial />
              {start + FIRST_EVENTS < inTopic.length && (
                <TimelineEventsSkeleton />
              )}
            </>
          }
        >
          <AllEvents events={all} />
        </Suspense>
      </TimelineView>
    </QueryStateProvider>
  );
};

/**
 * Someone who comes from another page sees a skeleton right away. Someone who
 * opens the page itself gets the first events with it, also without JavaScript,
 * which is why there is no `loading.tsx`.
 */
const TimelinePage: NextPage<TimelineProps> = async (props) => {
  const isFromAnotherPage = (await headers()).get('sec-fetch-dest') === 'empty';
  const timeline = <Timeline {...props} />;
  return isFromAnotherPage ? (
    <Suspense fallback={<TimelineSkeleton />}>{timeline}</Suspense>
  ) : (
    timeline
  );
};

export default TimelinePage;
