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

const getSize = (level: number) => {
  if (level <= 1) return 'text-[clamp(36px,4vw,42px)]';
  if (level === 2) return 'text-[28px]';
  return level === 3 ? 'text-[22px]' : 'text-lg';
};

/** A header of a published essay */
export const PublishedHeader = ({
  level: savedLevel,
  ...rest
}: { level: number } & ComponentProps<'h2'>) => {
  // The title of the page is the only h1, so a level 1 header only looks larger
  const level = Math.max(savedLevel, 2);
  const Component = `h${level}` as 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
  return (
    <Component
      className={`text-balance font-serif leading-tight ${getSize(savedLevel)}`}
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
