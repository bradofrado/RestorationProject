import Link from 'next/link';
import { Suspense, type FC } from 'react';
import TabControl, { type TabItem } from '~/utils/components/base/tab';
import { EssayPicker } from '~/utils/components/essay-editor/essay-picker';
import { EditTimelineItems } from '~/utils/components/edit/edit-timeline-items';
import { FeedbackView } from '~/utils/components/feedback/feedback-view';
import { HistoryView } from '~/utils/components/history/history-view';
import { PeopleView } from '~/utils/components/people/people-view';
import { ReviewLabel } from '~/utils/components/suggestions/review-label';
import { ReviewView } from '~/utils/components/suggestions/review-view';
import { canEdit } from '~/utils/can-edit';
import { type User } from '~/utils/types/auth';
import { type HistoryFilter } from '~/utils/types/history';

type Tab = 'page' | 'timeline' | 'history' | 'review' | 'people' | 'feedback';

interface EditTabsProps {
  tab: Tab;
  viewer: User;
  /** For the history */
  filter?: HistoryFilter;
}

export const EditTabs: FC<EditTabsProps> = ({ tab, viewer, filter }) => {
  const tabItems: (TabItem & { tab: Tab })[] = [
    {
      tab: 'page',
      label: 'Essays',
      component: <EssayPicker canCreate={canEdit(viewer)} />,
      href: '/edit/essays',
    },
    {
      tab: 'timeline',
      label: 'Timeline Items',
      component: <EditTimelineItems />,
      href: '/edit/timelines',
    },
    {
      tab: 'history',
      label: 'History',
      component: <HistoryView filter={filter} />,
      href: '/edit/history',
    },
  ];
  if (viewer.role === 'admin') {
    tabItems.push(
      {
        tab: 'review',
        label: <ReviewLabel />,
        component: <ReviewView />,
        href: '/edit/review',
      },
      {
        tab: 'people',
        label: 'People',
        component: <PeopleView viewerId={viewer.id} />,
        href: '/edit/people',
      },
      {
        tab: 'feedback',
        label: 'Feedback',
        component: <FeedbackView />,
        href: '/edit/feedback',
      }
    );
  }
  // People who were only invited to an essay cannot change the timeline
  const shown = tabItems.filter(
    (item) => canEdit(viewer) || item.tab !== 'timeline' || tab === 'timeline'
  );
  return (
    <div className="mx-auto mb-10 w-full max-w-4xl px-4 pt-6 sm:px-24">
      <Link
        href="/timeline"
        className="text-xs font-bold uppercase italic text-gray-600 no-underline hover:text-gray-800"
      >
        &lt; Back to timeline
      </Link>
      <Suspense>
        <TabControl
          selectedIndex={shown.findIndex((item) => item.tab === tab)}
          items={shown}
          className="w-full px-2 py-6 sm:px-0"
        />
      </Suspense>
    </div>
  );
};
