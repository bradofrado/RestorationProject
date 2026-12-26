import { toStoredDate } from '~/utils/event-date';
import { type EventPage } from '~/utils/types/page';
import {
  type RestorationTimelineItem,
  type TimelineCategory,
} from '~/utils/types/timeline';

let nextId = 1;
export const createItem = (
  item: Partial<RestorationTimelineItem>
): RestorationTimelineItem => ({
  id: nextId++,
  version: 0,
  date: '1827-01-01',
  endDate: null,
  sortTime:
    item.date === null
      ? null
      : toStoredDate(item.date ?? '1827-01-01').getTime(),
  subcategory: null,
  text: 'Event',
  links: [],
  categories: [],
  x: null,
  y: null,
  mapImage: null,
  ...item,
});

export const createCategory = (
  category: Partial<TimelineCategory>
): TimelineCategory => ({
  id: 1,
  version: 0,
  name: 'Topic',
  pageId: null,
  color: '#000',
  items: [],
  ...category,
});

type Block = [
  component: EventPage['settings'][number]['component'],
  content: string,
  properties?: Record<string, unknown>
];

export const createPage = (
  blocks: Block[],
  page: Partial<EventPage> = {}
): EventPage => ({
  id: 'page',
  title: 'Essay title',
  description: 'About the essay',
  url: 'essay',
  isPublished: true,
  settings: blocks.map(([component, content, properties], i) => ({
    id: i + 1,
    pageId: 'page',
    component,
    order: i,
    data: {
      content,
      properties: properties
        ? JSON.stringify({ margin: 0, color: '#ad643a', ...properties })
        : null,
    },
  })),
  ...page,
});
