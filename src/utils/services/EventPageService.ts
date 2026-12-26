import { api } from '~/utils/api';
import { type RestorationTimelineItem } from '../types/timeline';

export const useGetPages = () => {
  return api.page.getPages.useQuery();
};

export const countLinks = (items: RestorationTimelineItem[]) => {
  return items.reduce((prev, curr) => prev + curr.links.length, 0);
};

export type EventPageComponent = React.FC<{
  linkCount: number;
}>;
