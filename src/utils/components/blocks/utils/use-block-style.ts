import { setStyleFromSettings } from '~/utils/utils';
import { useAnnotationLink } from '../../event-page/annotation-provider';
import { type SettingsComponentSettings } from './settings-component';

/** Published essays keep a block's margin, but use the site's own colors */
export const useBlockStyle = ({ margin, color }: SettingsComponentSettings) => {
  const { isPublished } = useAnnotationLink();
  return setStyleFromSettings(isPublished ? { margin } : { margin, color });
};
