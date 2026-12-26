import { toBlockData } from '~/utils/essay-document/block-data';
import { publishedComponents } from '../blocks/utils/published-components';

/** A block without text, as readers will see it. Its links do not work here. */
export const BlockPreview = ({
  block,
}: {
  block: Parameters<typeof toBlockData>[0];
}) => {
  const { component, content, settings } = toBlockData(block);
  const Component = publishedComponents[component];
  return (
    <div
      className="pointer-events-none w-full"
      // React 18 does not know this attribute
      ref={(element) => element?.setAttribute('inert', '')}
    >
      <Component
        data={{
          content,
          properties: JSON.stringify({ margin: 0, color: '#000', ...settings }),
        }}
      />
    </div>
  );
};
