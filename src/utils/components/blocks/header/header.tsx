'use client';

import { decode } from 'entities';
import Header, {
  HeaderLevelsSchema,
  type HeaderProps,
} from '../../base/header';
import { useParseSettings } from '../utils/parse-settings';
import { SettingsComponentSettingsSchema } from '../utils/settings-component';
import { type DataComponent } from '../utils/types';
import { type z } from 'zod';
import { type ComponentProps, type FC } from 'react';
import { useAnnotationLink } from '../../event-page/annotation-provider';
import { useBlockStyle } from '../utils/use-block-style';

export const HeaderSettingsSchema = SettingsComponentSettingsSchema.extend({
  level: HeaderLevelsSchema,
});
export type HeaderSettings = z.infer<typeof HeaderSettingsSchema>;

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

export const HeaderBlock: FC<DataComponent & HeaderProps> = ({
  data,
  ...rest
}) => {
  const settings = useParseSettings(data.properties, HeaderSettingsSchema, {
    level: 2,
  });
  const style = useBlockStyle(settings);
  const { isPublished } = useAnnotationLink();

  if (isPublished) {
    return (
      <PublishedHeader {...rest} level={settings.level} style={style}>
        {decode(data?.content ?? '')}
      </PublishedHeader>
    );
  }

  return (
    <Header
      className="py-2"
      level={settings.level}
      key={data?.content}
      style={style}
      {...rest}
    >
      {data?.content}
    </Header>
  );
};
