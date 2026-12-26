import { type ComponentType } from '../components/blocks/utils/types';
import { parseImages, parseItemIds, type EssayDocumentBlock } from './schema';

type SettingsBlock = Extract<
  EssayDocumentBlock,
  { type: 'timeline' | 'topicList' | 'essayImage' | 'carousel' | 'custom' }
>;

/** What the components for the old blocks need to show a block without text */
export const toBlockData = (
  block: Pick<SettingsBlock, 'type' | 'props'>
): {
  component: ComponentType;
  content: string;
  settings: Record<string, unknown>;
} => {
  const { type, props } = block as SettingsBlock;
  switch (type) {
    case 'timeline':
      return {
        component: 'Timeline',
        content: String(props.categoryId),
        settings: {
          dotColor: '#ad643a',
          timelineItemIds: parseItemIds(props.itemIds),
        },
      };
    case 'topicList':
      return {
        component: 'List',
        content: String(props.categoryId),
        settings: {
          items: [],
          group: props.group,
          timelineItemIds: parseItemIds(props.itemIds),
        },
      };
    case 'essayImage':
      return {
        component: 'Image',
        content: props.url,
        settings: { alt: props.alt, height: props.height },
      };
    case 'carousel':
      return {
        component: 'Carousel',
        content: 'custom',
        settings: { images: parseImages(props.images), height: props.height },
      };
    case 'custom':
      return { component: 'Custom', content: props.name, settings: {} };
  }
};
