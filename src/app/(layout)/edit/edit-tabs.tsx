import Link from 'next/link';
import { Suspense, type FC } from 'react';
import TabControl, { type TabItem } from '~/utils/components/base/tab';
import { EssayPicker } from '~/utils/components/essay-editor/essay-picker';
import { EditTimelineItems } from '~/utils/components/edit/edit-timeline-items';
import { HistoryView } from '~/utils/components/history/history-view';
import { type HistoryFilter } from '~/utils/types/history';

const TABS = ['page', 'timeline', 'history'] as const;

interface EditTabsProps {
  tab: (typeof TABS)[number];
  /** For the history */
  filter?: HistoryFilter;
}

export const EditTabs: FC<EditTabsProps> = ({ tab, filter }) => {
  const tabItems: TabItem[] = [
    {
      label: 'Essays',
      component: <EssayPicker />,
      href: '/edit/essays',
    },
    {
      label: 'Timeline Items',
      component: <EditTimelineItems />,
      href: '/edit/timelines',
    },
    {
      label: 'History',
      component: <HistoryView filter={filter} />,
      href: '/edit/history',
    },
  ];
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
          selectedIndex={TABS.indexOf(tab)}
          items={tabItems}
          className="w-full px-2 py-6 sm:px-0"
        />
      </Suspense>
    </div>
  );
};
