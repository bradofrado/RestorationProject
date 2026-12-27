import { createReactBlockSpec } from '@blocknote/react';
import { CUSTOM_COMPONENT_OPTIONS } from '../blocks/custom/custom-names';
import { type BlockSettingsProps, ControlDropdown } from './block-controls';
import { BlockPreview } from './block-preview';

export const CustomSettings = ({
  props,
  onChange,
}: BlockSettingsProps<{ name: string }>) => (
  <ControlDropdown
    label="Custom block"
    placeholder="Pick a block"
    value={props.name}
    items={CUSTOM_COMPONENT_OPTIONS.map((name) => ({
      id: name as string,
      name,
    }))}
    onChange={(name) => onChange({ name })}
  />
);

export const createCustomSpec = createReactBlockSpec(
  {
    type: 'custom',
    content: 'none',
    propSchema: { name: { default: CUSTOM_COMPONENT_OPTIONS[0] as string } },
  },
  { render: ({ block }) => <BlockPreview block={block} /> }
);
