import { createReactBlockSpec } from '@blocknote/react';
import { CUSTOM_COMPONENT_OPTIONS } from '../blocks/custom/custom';
import { BlockControls, ControlDropdown } from './block-controls';
import { BlockPreview } from './block-preview';

export const createCustomSpec = createReactBlockSpec(
  {
    type: 'custom',
    content: 'none',
    propSchema: { name: { default: CUSTOM_COMPONENT_OPTIONS[0] as string } },
  },
  {
    render: ({ block, editor }) => (
      <div className="w-full">
        <BlockControls>
          <ControlDropdown
            label="Custom block"
            placeholder="Pick a block"
            value={block.props.name}
            items={CUSTOM_COMPONENT_OPTIONS.map((name) => ({
              id: name as string,
              name,
            }))}
            onChange={(name) => editor.updateBlock(block, { props: { name } })}
          />
        </BlockControls>
        <BlockPreview block={block} />
      </div>
    ),
  }
);
