import { type RestorationTimelineItem } from './types/timeline';

/** The items that a list or timeline block shows, in order */
export const selectItems = <T extends Pick<RestorationTimelineItem, 'id'>>(
  items: T[],
  selectedIds: number[] | undefined
): T[] =>
  selectedIds ? items.filter(({ id }) => selectedIds.includes(id)) : items;

export const groupBySubcategory = <
  T extends Pick<RestorationTimelineItem, 'subcategory'>
>(
  items: T[]
): { title: string | null; items: T[] }[] => {
  const groups = new Map<string | null, T[]>();
  for (const item of items) {
    const title = item.subcategory || null;
    groups.set(title, [...(groups.get(title) ?? []), item]);
  }
  return Array.from(groups, ([title, items]) => ({ title, items }));
};
