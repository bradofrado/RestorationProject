import {
  DraftSkeleton,
  ListSkeleton,
  TextSkeleton,
} from '~/utils/components/base/skeleton';
import {
  TimelineEventsSkeleton,
  TimelineSkeleton,
} from '~/utils/components/Timeline/timeline-skeleton';
import { render, screen } from './util';

it.each([
  ['a list', <ListSkeleton key="" />],
  ['a text', <TextSkeleton key="" />],
  ['a draft', <DraftSkeleton key="" />],
  ['the events', <TimelineEventsSkeleton key="" />],
  ['the timeline', <TimelineSkeleton key="" />],
])('%s says once that it is loading', (_, skeleton) => {
  render(skeleton);
  expect(screen.getByRole('status')).toHaveTextContent(/^Loading/);
});
