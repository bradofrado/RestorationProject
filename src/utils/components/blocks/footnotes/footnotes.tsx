'use client';

import { type FC } from 'react';
import { type DataComponent } from '../utils/types';
import { useAnnotationLink } from '../../event-page/annotation-provider';
import { HeaderLevelsSchema } from '../../base/header';
import { getBlockStyle } from '../utils/block-style';
import { FootnoteList } from '../../event-page/footnotes';
import { useParseSettings } from '../utils/parse-settings';
import { SettingsComponentSettingsSchema } from '../utils/settings-component';
import z from 'zod';

export const footnotesSettingsSchema = SettingsComponentSettingsSchema.extend({
  title: z.string().default('Footnotes'),
  headerLevel: HeaderLevelsSchema.default(2),
});

export const FootnotesBlock: FC<DataComponent> = ({ data }) => {
  const { footnotes = [] } = useAnnotationLink();
  const settings = useParseSettings(data.properties, footnotesSettingsSchema, {
    title: 'Footnotes',
    headerLevel: 2,
  });

  return (
    <FootnoteList
      title={settings.title || 'Footnotes'}
      footnotes={footnotes}
      style={getBlockStyle(settings)}
    />
  );
};
