import { toBlockData } from '~/utils/essay-document/block-data';
import { publishedComponents } from '../blocks/utils/published-components';

/** A block of a document that has settings instead of text */
export const SettingsBlock = ({
  block,
}: {
  block: Parameters<typeof toBlockData>[0];
}) => {
  const { component, content, settings } = toBlockData(block);
  const Component = publishedComponents[component];
  return (
    <Component
      data={{
        content,
        properties: JSON.stringify({ margin: 0, color: '#000', ...settings }),
      }}
    />
  );
};
