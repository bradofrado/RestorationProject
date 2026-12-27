'use client';

import z from 'zod';
import { SettingsComponentSettingsSchema } from '../utils/settings-component';
import { type DataComponent } from '../utils/types';
import { useGetCategory } from '~/utils/services/TimelineService';
import { useParseSettings } from '../utils/parse-settings';
import { type FC } from 'react';
import { selectItems } from '~/utils/timeline-items';
import { getBlockStyle } from '../utils/block-style';
import { ListSkeleton } from '../../base/skeleton';
import { Placeholder } from '../utils/placeholder';
import {
  DisplayList,
  DisplayListItem,
  QuoteGroups,
  TimelineListItem,
} from '../../event-page/display-list';

export const listSettingsSchema = SettingsComponentSettingsSchema.extend({
  group: z.boolean(),
  items: z.array(z.string()),
  timelineItemIds: z.optional(z.array(z.number())),
});
export const ListBlock: FC<DataComponent> = ({ data }) => {
  const query = useGetCategory(Number(data.content));
  const settings = useParseSettings(data.properties, listSettingsSchema, {
    group: false,
    items: [],
  });

  const style = getBlockStyle(settings);

  if (data.content == 'custom' && !settings.items.length) {
    return (
      <div style={style}>
        <Placeholder>List is empty</Placeholder>
      </div>
    );
  }
  if (data.content == 'custom') {
    const items = settings.items;
    return (
      <div style={style}>
        <DisplayList
          items={items.map((x) => ({ text: x }))}
          ListComponent={DisplayListItem}
        />
      </div>
    );
  }

  if (query.isLoading) return <ListSkeleton rows={3} lines={1} />;
  if (query.isError) {
    return <></>;
  }

  const items = selectItems(query.data.items, settings.timelineItemIds);

  if (items.length === 0) {
    return (
      <div style={style}>
        <Placeholder>List is empty</Placeholder>
      </div>
    );
  }

  if (settings.group) {
    return (
      <div style={style}>
        <QuoteGroups items={items} />
      </div>
    );
  }

  return (
    <div style={style}>
      <DisplayList items={items} ListComponent={TimelineListItem} />
    </div>
  );
};
