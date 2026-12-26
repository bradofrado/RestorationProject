'use client';

import { useParseSettings } from '../utils/parse-settings';
import { SettingsComponentSettingsSchema } from '../utils/settings-component';
import { DataComponent } from '../utils/types';
import { PropsOf } from '~/utils/types/polymorphic';
import { FC } from 'react';
import { getBlockStyle } from '../utils/block-style';
import { PublishedText } from '../annotation/published-text';

export const ParagraphBlock: FC<DataComponent & PropsOf<'p'>> = ({
  data,
  ...rest
}) => {
  const settings = useParseSettings(
    data.properties,
    SettingsComponentSettingsSchema,
    {}
  );
  const style = getBlockStyle(settings);

  return (
    <>
      <p
        key={data.content}
        className="py-2 [overflow-wrap:anywhere]"
        style={style}
        {...rest}
      >
        {data.content ? <PublishedText text={data.content} /> : 'Text'}
      </p>
    </>
  );
};
