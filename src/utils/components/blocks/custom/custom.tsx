import { type FC } from 'react';
import { type DataComponent } from '../utils/types';
import BomHeatmap from './bom-heatmap-names';
import {
  CUSTOM_COMPONENT_OPTIONS,
  type CustomComponentKey,
} from './custom-names';

const CUSTOM_COMPONENTS: Record<CustomComponentKey, FC> = {
  'BOM Names Heatmap': BomHeatmap,
};

export const CustomBlock: FC<DataComponent> = ({ data }) => {
  const key = (data.content ||
    CUSTOM_COMPONENT_OPTIONS[0]) as CustomComponentKey;
  const Component =
    CUSTOM_COMPONENTS[key] ?? CUSTOM_COMPONENTS[CUSTOM_COMPONENT_OPTIONS[0]];
  return <Component />;
};
