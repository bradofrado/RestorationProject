import { type CSSProperties } from 'react';
import { type SettingsComponentSettings } from './settings-component';

/** Essays keep a block's margin, but use the site's own colors */
export const getBlockStyle = ({
  margin,
}: SettingsComponentSettings): CSSProperties => {
  const padding = margin ? `${margin / 4}rem` : undefined;
  return { paddingTop: padding, paddingBottom: padding };
};
