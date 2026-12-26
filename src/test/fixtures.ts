import { type EventPage } from '~/utils/types/page';
import {
  type RestorationTimelineItem,
  type TimelineCategory,
} from '~/utils/types/timeline';

/** Midnight in Utah, which is how the live site stores dates */
export const utah = (year: number, month = 1, day = 1) =>
  new Date(Date.UTC(year, month - 1, day, 6, 59, 56));

let nextId = 1;
export const createItem = (
  item: Partial<RestorationTimelineItem>
): RestorationTimelineItem => ({
  id: nextId++,
  date: utah(1827),
  endDate: null,
  subcategory: null,
  text: 'Event',
  links: [],
  categories: [],
  type: 'EXACT',
  x: null,
  y: null,
  mapImage: null,
  ...item,
});

export const createCategory = (
  category: Partial<TimelineCategory>
): TimelineCategory => ({
  id: 1,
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
