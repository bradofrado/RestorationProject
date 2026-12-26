'use client';

import { useMemo, type FC } from 'react';
import { type DataComponent } from '../utils/types';
import { QuoteCard } from '../../event-page/display-list';
import z from 'zod';
import { SettingsComponentSettingsSchema } from '../utils/settings-component';
import { useParseSettings } from '../utils/parse-settings';
import { getBlockStyle } from '../utils/block-style';
import { annotationLinkSchema } from '../annotation/constants';
import { PublishedText } from '../annotation/published-text';

export const quoteBlockSettingsSchema = SettingsComponentSettingsSchema.extend({
  quote: z.string(),
  reference: z.string().nullable(),
  links: z.array(annotationLinkSchema),
  isVerse: z.optional(z.boolean()).default(false),
});

export const QuoteBlock: FC<DataComponent> = ({ data }) => {
  const settings = useParseSettings(data.properties, quoteBlockSettingsSchema, {
    quote: '',
    reference: null,
    links: [],
  });

  const style = getBlockStyle(settings);

  const verses = useMemo(() => {
    if (!data.content) return [];
    // Split at every number, keeping the number at the start of each split
    // e.g. "1In the beginning2God created" => ["1In the beginning", "2God created"]
    // Use a regex to split at each number, but keep the number
    // Numbers between brackets belong to the URL of a citation
    const parts = data.content.split(/(?=\b\d+)(?![^\[]*\])/g).filter(Boolean);
    return parts;
  }, [data.content]);

  return (
    <QuoteCard source={settings.reference} links={settings.links} style={style}>
      {settings.isVerse
        ? verses.map((verse, i) => (
            <span className="block [&:not(:first-child)]:mt-2" key={i}>
              <PublishedText text={verse} />
            </span>
          ))
        : data.content}
    </QuoteCard>
  );
};
