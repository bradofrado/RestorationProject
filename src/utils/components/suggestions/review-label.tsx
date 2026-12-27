'use client';

import { api } from '~/utils/api';

/** The name of the tab, with how many suggestions wait */
export const ReviewLabel = () => {
  const { data: count } = api.suggestions.countPending.useQuery();
  return <>Review{count ? ` (${count})` : ''}</>;
};
