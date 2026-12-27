import { z } from 'zod';
import { listBlocks, type PlacedBlock } from './block-list';
import { type EssayDocumentBlock } from './schema';

/**
 * In which revision each block of a draft last changed or moved. A block that
 * comes after a new or removed one counts as moved. `revision` is the draft that
 * it is about. An older release saves drafts without updating this, and then the
 * two differ.
 */
const blockRevisionsSchema = z.object({
  revision: z.number(),
  blocks: z.record(z.number()),
});
export type BlockRevisions = z.infer<typeof blockRevisionsSchema>;

const describe = ({
  block: { children: _, ...block },
  ...place
}: PlacedBlock) => JSON.stringify([place.parentId, place.after, block]);

const read = (stored: unknown, revision: number) => {
  const { data } = blockRevisionsSchema.safeParse(stored);
  return data?.revision === revision ? data.blocks : undefined;
};

/** What to store with the draft that comes after `revision` */
export const updateBlockRevisions = ({
  before,
  after,
  stored,
  revision,
}: {
  before: EssayDocumentBlock[];
  after: EssayDocumentBlock[];
  stored: unknown;
  revision: number;
}): BlockRevisions => {
  const known = read(stored, revision);
  const old = new Map(listBlocks(before).map((x) => [x.block.id, describe(x)]));
  return {
    revision: revision + 1,
    blocks: Object.fromEntries(
      listBlocks(after).map((placed) => {
        const { id } = placed.block;
        return [
          id,
          old.get(id) === describe(placed)
            ? // Unknown means that it changed at some time up to then
              known?.[id] ?? revision
            : revision + 1,
        ];
      })
    ),
  };
};

/** The blocks that are different from how they were in the revision `since` */
export const getBlocksChangedSince = ({
  blocks,
  stored,
  revision,
  since,
}: {
  blocks: EssayDocumentBlock[];
  stored: unknown;
  /** Of these blocks */
  revision: number;
  since: number;
}): PlacedBlock[] => {
  const known = read(stored, revision);
  return listBlocks(blocks).filter(
    ({ block }) => (known?.[block.id] ?? revision) > since
  );
};
