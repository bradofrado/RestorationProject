import { type EssayDocumentBlock } from './schema';
import { formatBlock, type FormattedBlock } from './text-format';

/** A block, and where it is */
export interface PlacedBlock {
  block: EssayDocumentBlock;
  /** The block that it is indented under */
  parentId?: string;
  /** The block before it, at the same level */
  after: string | null;
}

/** Every block in reading order, with its place */
export const listBlocks = (
  blocks: EssayDocumentBlock[],
  parentId?: string
): PlacedBlock[] =>
  blocks.flatMap((block, i) => [
    { block, parentId, after: blocks[i - 1]?.id ?? null },
    ...listBlocks(block.children, block.id),
  ]);

export type ListedBlock = {
  id: string;
  parentId?: string;
} & FormattedBlock;

/** What Claude sees of a block */
export const formatPlacedBlock = ({
  block,
  parentId,
}: PlacedBlock): ListedBlock => ({
  id: block.id,
  ...(parentId !== undefined && { parentId }),
  ...formatBlock(block),
});
