'use client';

import { decode } from 'entities';
import { HeaderLevelsSchema } from '../../base/header';
import { useParseSettings } from '../utils/parse-settings';
import { SettingsComponentSettingsSchema } from '../utils/settings-component';
import { type DataComponent } from '../utils/types';
import { type ComponentProps, type FC } from 'react';
import { getBlockStyle } from '../utils/block-style';

export const HeaderSettingsSchema = SettingsComponentSettingsSchema.extend({
  level: HeaderLevelsSchema,
});

/** A header of a published essay */
export const PublishedHeader = ({
  level: savedLevel,
  ...rest
}: { level: number } & ComponentProps<'h2'>) => {
  // The title of the page is the only level 1 header
  const level = Math.max(savedLevel, 2);
  const Component = `h${level}` as 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
  return (
    <Component
      className={`text-balance font-serif leading-tight ${
        level === 2 ? 'text-[32px]' : level === 3 ? 'text-2xl' : 'text-xl'
      }`}
      {...rest}
    />
  );
};

export const HeaderBlock: FC<DataComponent & { id?: string }> = ({
  data,
  id,
}) => {
  const settings = useParseSettings(data.properties, HeaderSettingsSchema, {
    level: 2,
  });

  return (
    <PublishedHeader
      id={id}
      level={settings.level}
      style={getBlockStyle(settings)}
    >
      {decode(data.content)}
    </PublishedHeader>
  );
};
