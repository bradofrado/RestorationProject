import { createReactBlockSpec } from '@blocknote/react';
import { type ReactNode, useState } from 'react';
import { parseItemIds } from '~/utils/essay-document/schema';
import {
  useGetCategories,
  useGetCategory,
} from '~/utils/services/TimelineService';
import Button from '../base/buttons/button';
import { CheckboxInput } from '../base/input';
import { SelectTimelineItemsModal } from '../blocks/timeline/select-items-modal';
import { BlockControls, ControlDropdown } from './block-controls';
import { BlockPreview } from './block-preview';

interface TopicSettings {
  categoryId: number;
  itemIds: string;
}

interface TopicControlsProps extends TopicSettings {
  onChange: (settings: TopicSettings) => void;
  children?: ReactNode;
}

const TopicControls = ({
  categoryId,
  itemIds,
  onChange,
  children,
}: TopicControlsProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const { data: categories = [] } = useGetCategories();
  const { data: category } = useGetCategory(categoryId);
  const allIds = category?.items.map(({ id }) => id) ?? [];
  const selectedIds = parseItemIds(itemIds);
  const count = allIds.filter((id) => selectedIds?.includes(id)).length;

  return (
    <BlockControls>
      <ControlDropdown
        label="Topic"
        placeholder="Pick a topic"
        value={categoryId}
        items={categories.map(({ id, name }) => ({ id, name }))}
        // The chosen events belong to the old topic
        onChange={(id) => onChange({ categoryId: id, itemIds: '' })}
      />
      {category && (
        <>
          <Button mode="secondary" onClick={() => setIsOpen(true)}>
            Choose events
          </Button>
          {selectedIds ? (
            <>
              <span>
                {count} of {allIds.length} events
              </span>
              <Button
                mode="secondary"
                onClick={() => onChange({ categoryId, itemIds: '' })}
              >
                Show all
              </Button>
            </>
          ) : (
            <span>All events, including ones added later</span>
          )}
          {children}
        </>
      )}
      <SelectTimelineItemsModal
        // Starts again from the saved choice each time it opens
        key={`${categoryId} ${itemIds} ${String(isOpen)}`}
        categoryId={categoryId}
        selectedItems={selectedIds ?? allIds}
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        onConfirm={(ids) => {
          setIsOpen(false);
          onChange({ categoryId, itemIds: JSON.stringify(ids) });
        }}
      />
    </BlockControls>
  );
};

export const createTimelineSpec = createReactBlockSpec(
  {
    type: 'timeline',
    content: 'none',
    propSchema: { categoryId: { default: 0 }, itemIds: { default: '' } },
  },
  {
    render: ({ block, editor }) => (
      <div className="w-full">
        <TopicControls
          {...block.props}
          onChange={(props) => editor.updateBlock(block, { props })}
        />
        <BlockPreview block={block} />
      </div>
    ),
  }
);

export const createTopicListSpec = createReactBlockSpec(
  {
    type: 'topicList',
    content: 'none',
    propSchema: {
      categoryId: { default: 0 },
      itemIds: { default: '' },
      group: { default: false },
    },
  },
  {
    render: ({ block, editor }) => (
      <div className="w-full">
        <TopicControls
          categoryId={block.props.categoryId}
          itemIds={block.props.itemIds}
          onChange={(props) => editor.updateBlock(block, { props })}
        >
          <label className="flex items-center gap-2">
            <CheckboxInput
              value={block.props.group}
              onChange={(group) =>
                editor.updateBlock(block, { props: { group } })
              }
            />
            Show as quote cards
          </label>
        </TopicControls>
        <BlockPreview block={block} />
      </div>
    ),
  }
);
