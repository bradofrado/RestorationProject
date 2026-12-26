import { createReactBlockSpec } from '@blocknote/react';
import { useState } from 'react';
import { parseItemIds } from '~/utils/essay-document/schema';
import {
  useGetCategories,
  useGetCategory,
} from '~/utils/services/TimelineService';
import Button from '../base/buttons/button';
import { SelectTimelineItemsModal } from '../blocks/timeline/select-items-modal';
import { BlockPreview } from './block-preview';

interface TopicSettings {
  categoryId: number;
  itemIds: string;
}

interface TopicControlsProps extends TopicSettings {
  onChange: (settings: TopicSettings) => void;
}

const TopicControls = ({
  categoryId,
  itemIds,
  onChange,
}: TopicControlsProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const { data: categories = [] } = useGetCategories();
  const { data: category } = useGetCategory(categoryId);
  const allIds = category?.items.map(({ id }) => id) ?? [];
  const selectedIds = parseItemIds(itemIds);
  const count = allIds.filter((id) => selectedIds?.includes(id)).length;

  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-md bg-tint p-2 font-sans text-sm">
      <select
        aria-label="Topic"
        className="rounded-md border border-gray-300 py-1 pl-2 pr-8 text-sm"
        value={categoryId}
        onChange={(e) =>
          // The chosen events belong to the old topic
          onChange({ categoryId: Number(e.target.value), itemIds: '' })
        }
      >
        {!category && <option value={categoryId}>Pick a topic</option>}
        {categories.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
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
    </div>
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
