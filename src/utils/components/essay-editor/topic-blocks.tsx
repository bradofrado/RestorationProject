import { createReactBlockSpec } from '@blocknote/react';
import { type PropsWithChildren, useState } from 'react';
import { parseItemIds } from '~/utils/essay-document/schema';
import {
  useGetCategories,
  useGetCategory,
} from '~/utils/services/TimelineService';
import Button from '../base/buttons/button';
import { CheckboxInput } from '../base/input';
import { Placeholder } from '../blocks/utils/placeholder';
import { SelectTimelineItemsModal } from '../blocks/timeline/select-items-modal';
import { type BlockSettingsProps, ControlDropdown } from './block-controls';
import { BlockPreview } from './block-preview';

interface TopicProps {
  categoryId: number;
  itemIds: string;
}

const useTopic = ({ categoryId, itemIds }: TopicProps) => {
  const { data: category } = useGetCategory(categoryId);
  const allIds = category?.items.map(({ id }) => id) ?? [];
  const selectedIds = parseItemIds(itemIds);
  const count = selectedIds
    ? allIds.filter((id) => selectedIds.includes(id)).length
    : allIds.length;
  return { category, allIds, selectedIds, count };
};

export const TopicSettings = ({
  props: { categoryId, itemIds },
  onChange,
  children,
}: PropsWithChildren<BlockSettingsProps<TopicProps>>) => {
  const [isOpen, setIsOpen] = useState(false);
  const { data: categories = [] } = useGetCategories();
  const { category, allIds, selectedIds, count } = useTopic({
    categoryId,
    itemIds,
  });

  return (
    <>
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
                onClick={() => onChange({ itemIds: '' })}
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
          onChange({ itemIds: JSON.stringify(ids) });
        }}
      />
    </>
  );
};

export const TopicListSettings = ({
  props,
  onChange,
}: BlockSettingsProps<TopicProps & { group: boolean }>) => (
  <TopicSettings props={props} onChange={onChange}>
    <label className="flex items-center gap-2">
      <CheckboxInput
        value={props.group}
        onChange={(group) => onChange({ group })}
      />
      Show as quote cards
    </label>
  </TopicSettings>
);

const TopicPreview = ({
  name,
  block,
}: {
  name: string;
  block: Parameters<typeof BlockPreview>[0]['block'] & { props: TopicProps };
}) => {
  const { category, count } = useTopic(block.props);
  if (!category) return <Placeholder>{name}: no topic yet</Placeholder>;
  if (!count) {
    return (
      <Placeholder>
        {name}: no events from {category.name}
      </Placeholder>
    );
  }
  return <BlockPreview block={block} />;
};

export const createTimelineSpec = createReactBlockSpec(
  {
    type: 'timeline',
    content: 'none',
    propSchema: { categoryId: { default: 0 }, itemIds: { default: '' } },
  },
  { render: ({ block }) => <TopicPreview name="Timeline" block={block} /> }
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
  { render: ({ block }) => <TopicPreview name="Topic list" block={block} /> }
);
