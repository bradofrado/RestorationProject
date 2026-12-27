import { type EssayDocumentBlock } from './schema';
import {
  FormatError,
  type FormattedBlock,
  type FormattedFootnote,
  parseBlock,
} from './text-format';

/** A footnote that is new needs the passage that supports it */
export type NewBlock = FormattedBlock & {
  footnotes?: (FormattedFootnote & { quote?: string })[];
};

interface Place {
  /** The block to put it after, at the same level. Null puts it first. */
  after: string | null;
  /** With `after` null, puts it first among the blocks indented under this one */
  parentId?: string;
}

export type BlockChange =
  | ({ op: 'insert'; blocks: NewBlock[] } & Place)
  | { op: 'replace'; id: string; block: NewBlock }
  | ({ op: 'move'; id: string } & Place)
  | { op: 'delete'; id: string };

interface Found {
  list: EssayDocumentBlock[];
  index: number;
  block: EssayDocumentBlock;
}

const find = (blocks: EssayDocumentBlock[], id: string): Found | undefined => {
  for (const [index, block] of blocks.entries()) {
    if (block.id === id) return { list: blocks, index, block };
    const found = find(block.children, id);
    if (found) return found;
  }
  return undefined;
};

/** Adds where it went wrong to the error, and stops everything */
const within = <T>(path: (string | number)[], run: () => T): T => {
  try {
    return run();
  } catch (error) {
    throw error instanceof FormatError
      ? new FormatError(error.message, [...path, ...error.path])
      : error;
  }
};

/** Runs every change in order, on a copy. One that is wrong refuses them all. */
export const editBlocks = (
  blocks: EssayDocumentBlock[],
  changes: BlockChange[],
  createId: () => string
) => {
  const edited = structuredClone(blocks);
  const insertedIds: string[] = [];

  const get = (id: string, field: string) => {
    const found = find(edited, id);
    if (!found) throw new FormatError(`There is no block "${id}"`, [field]);
    return found;
  };
  const place = (added: EssayDocumentBlock[], { after, parentId }: Place) => {
    if (after !== null) {
      if (parentId !== undefined) {
        throw new FormatError('Only use this when "after" is null', [
          'parentId',
        ]);
      }
      const { list, index } = get(after, 'after');
      list.splice(index + 1, 0, ...added);
      return;
    }
    const list =
      parentId === undefined
        ? edited
        : get(parentId, 'parentId').block.children;
    list.unshift(...added);
  };

  const run = (change: BlockChange) => {
    switch (change.op) {
      case 'insert': {
        const added = change.blocks.map(
          (block, i): EssayDocumentBlock => ({
            ...within(['blocks', i], () => parseBlock(block)),
            id: createId(),
            children: [],
          })
        );
        place(added, change);
        insertedIds.push(...added.map(({ id }) => id));
        return;
      }
      case 'replace': {
        const { list, index, block } = get(change.id, 'id');
        list[index] = {
          ...within(['block'], () => parseBlock(change.block)),
          id: block.id,
          children: block.children,
        };
        return;
      }
      case 'move': {
        const { list, index, block } = get(change.id, 'id');
        const target = change.after ?? change.parentId;
        if (target !== undefined && find([block], target)) {
          throw new FormatError(
            'A block cannot move next to itself or under itself',
            [change.after === null ? 'parentId' : 'after']
          );
        }
        list.splice(index, 1);
        place([block], change);
        return;
      }
      case 'delete': {
        const { list, index, block } = get(change.id, 'id');
        if (block.children.length) {
          throw new FormatError(
            `${block.children.length} blocks are indented under this one. Move or delete those first`,
            ['id']
          );
        }
        list.splice(index, 1);
      }
    }
  };

  changes.forEach((change, i) => within(['changes', i], () => run(change)));
  return { blocks: edited, insertedIds };
};
