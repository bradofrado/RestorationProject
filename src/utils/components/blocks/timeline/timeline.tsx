'use client';

import { HexColorSchema } from '~/utils/types/colors';
import { SettingsComponentSettingsSchema } from '../utils/settings-component';
import { type DataComponent } from '../utils/types';
import { useGetCategory } from '~/utils/services/TimelineService';
import { useParseSettings } from '../utils/parse-settings';
import { ListSkeleton } from '../../base/skeleton';
import { Placeholder } from '../utils/placeholder';
import { selectItems } from '~/utils/timeline-items';
import { getBlockStyle } from '../utils/block-style';
import CondensedTimeline from '../../Timeline/CondensedTimeline';
import { type FC } from 'react';
import z from 'zod';

export const timelineBlockSettingsSchema =
  SettingsComponentSettingsSchema.extend({
    dotColor: HexColorSchema,
    timelineItemIds: z.optional(z.array(z.number())),
  });
export const TimelineBlock: FC<DataComponent> = ({ data, className }) => {
  const settings = useParseSettings(
    data.properties,
    timelineBlockSettingsSchema,
    { dotColor: '#ad643a' }
  );
  const style = getBlockStyle(settings);
  const query = useGetCategory(Number(data?.content));

  if (query.isLoading) return <ListSkeleton rows={3} />;
  if (query.isError) {
    return <Placeholder>Pick Timeline items</Placeholder>;
  }

  const items = selectItems(query.data.items, settings.timelineItemIds);

  return (
    <div style={style}>
      <CondensedTimeline items={items} className={className} />
    </div>
  );
};
