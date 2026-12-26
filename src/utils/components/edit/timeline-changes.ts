import {
  type EventFields,
  type RestorationTimelineItem,
  type TimelineCategory,
  type TopicFields,
} from '~/utils/types/timeline';

export const toEventFields = ({
  date,
  endDate,
  subcategory,
  text,
  links,
  x,
  y,
  mapImage,
  categories,
}: RestorationTimelineItem): EventFields => ({
  date,
  endDate,
  subcategory,
  text,
  links,
  x,
  y,
  mapImage,
  topicIds: categories.map(({ id }) => id),
});

export const toTopicFields = ({
  name,
  pageId,
  color,
}: TimelineCategory): TopicFields => ({ name, pageId, color });

/** The fields that differ, since an update only sends those */
export const getChanges = <T extends object>(before: T, after: T) =>
  Object.fromEntries(
    Object.entries(after).filter(
      ([key, value]) =>
        JSON.stringify(value) !== JSON.stringify(before[key as keyof T])
    )
  ) as Partial<T>;
