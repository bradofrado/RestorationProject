import { type ComponentProps } from 'react';
import { SettingsBlock } from '../event-page/settings-block';

/** A block without text, as readers will see it. Its links do not work here. */
export const BlockPreview = (props: ComponentProps<typeof SettingsBlock>) => (
  <div
    className="pointer-events-none w-full"
    // React 18 does not know this attribute
    ref={(element) => element?.setAttribute('inert', '')}
  >
    <SettingsBlock {...props} />
  </div>
);
