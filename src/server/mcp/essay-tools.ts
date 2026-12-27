import { z } from 'zod4';
import {
  getChangedBlocks,
  getEssayDraft,
  listEssays,
} from '~/server/dao/essayDAO';
import { ServiceError } from '~/server/services/error';
import { editEssayDraft } from '~/server/services/essay-edits';
import { createEssay } from '~/server/services/essays';
import {
  formatPlacedBlock,
  listBlocks,
} from '~/utils/essay-document/block-list';
import { essayDetailsSchema } from '~/utils/essay-document/details';
import { getPageUrl } from '~/utils/get-page-url';
import { getChangeUrl } from '~/utils/types/history';
import { getSiteUrl } from './config';
import { reason } from './event-tools';
import { defineTool, type Tool } from './tool';

const MAX_CHANGES = 50;
const MAX_BLOCKS = 100;
const MAX_TEXT = 20_000;

const getDraftUrl = (id: string) =>
  getSiteUrl(`/edit/essays?id=${encodeURIComponent(id)}`);

const NOT_PUBLISHED =
  'This changed the draft only. Readers will not see it until an owner publishes the essay on the website.';

const essayId = z
  .string()
  .min(1)
  .max(100)
  .describe('The id of an essay, from list_essays');
const blockId = z.string().min(1).max(100);

const link = z.url({ protocol: /^https?$/ }).max(2000);
const note = z
  .string()
  .trim()
  .max(2000)
  .optional()
  .describe('Shown to readers with the link, such as a title or page number');

const textFields = {
  text: z
    .string()
    .max(MAX_TEXT)
    .describe(
      'The text, with **bold**, *italic*, [words](https://example.com), and [^1] where the first of the footnotes goes. Write \\* for an asterisk that is part of the text.'
    ),
  footnotes: z
    .array(
      z.strictObject({
        link: link.describe('The address of the source'),
        note,
        quote: z
          .string()
          .trim()
          .min(1)
          .max(5000)
          .optional()
          .describe(
            'The passage that supports the text, copied exactly from the page at this link. Never written from memory. Needed for each footnote that the essay does not have yet.'
          ),
      })
    )
    .max(100)
    .optional()
    .describe(
      'The footnotes of this text in order: [^1] is the first one. Each is used once.'
    ),
};

const topicFields = {
  topicId: z.number().int().describe('From list_topics'),
  eventIds: z
    .union([z.literal('all'), z.array(z.number().int()).max(1000)])
    .describe(
      'The events of the topic to show, or "all", which also shows those that are added later'
    ),
};

const height = z
  .number()
  .min(1)
  .max(5000)
  .describe('The height in pixels, such as 300');
const alt = z
  .string()
  .max(2000)
  .describe('What the image shows, for people who cannot see it');
const url = z
  .string()
  .min(1)
  .max(2000)
  .describe('The address of an image that is already online');

const type = <T extends string>(name: T, description: string) =>
  z.literal(name).describe(description);

const block = z
  .discriminatedUnion('type', [
    z.strictObject({
      type: type('paragraph', 'A paragraph'),
      ...textFields,
    }),
    z.strictObject({
      type: type('heading', 'A header'),
      level: z.number().int().min(1).max(6).describe('2 for most headers'),
      ...textFields,
    }),
    z.strictObject({
      type: type('bulletListItem', 'One item of a list'),
      ...textFields,
    }),
    z.strictObject({
      type: type('numberedListItem', 'One item of a numbered list'),
      start: z
        .number()
        .int()
        .optional()
        .describe('The number of the first item, when it is not 1'),
      ...textFields,
    }),
    z.strictObject({
      type: type(
        'sourceQuote',
        'A quote from a source on its own card. The text is copied exactly.'
      ),
      ...textFields,
      reference: z
        .string()
        .max(2000)
        .describe('Who or what is quoted, such as "Moses 1:39"'),
      links: z
        .array(
          z.strictObject({ link: link.describe('Where the quote is'), note })
        )
        .max(50)
        .describe('The sources of the quote'),
      isVerse: z
        .boolean()
        .describe('True for scripture, which starts a line at each number'),
    }),
    z.strictObject({
      type: type('timeline', 'Events of a topic on a timeline'),
      ...topicFields,
    }),
    z.strictObject({
      type: type('topicList', 'Events of a topic as a list or cards'),
      ...topicFields,
      isGrouped: z.boolean().describe('True to group them by subcategory'),
    }),
    z.strictObject({
      type: type('essayImage', 'One image'),
      url,
      alt,
      height,
    }),
    z.strictObject({
      type: type('carousel', 'Several images to go through'),
      images: z
        .array(z.strictObject({ url, alt }))
        .min(1)
        .max(50)
        .describe('The images in order'),
      height,
    }),
    z.strictObject({
      type: type('custom', 'A special part of the site'),
      name: z.string().max(200).describe('Its name, such as in get_essay'),
    }),
  ])
  .describe('A block, without an id');

const place = {
  after: blockId
    .nullable()
    .describe(
      'The id of the block that it goes after, at the same level. Null for the start.'
    ),
  parentId: blockId
    .optional()
    .describe(
      'Only with "after" null: the block to indent it under, as the first one'
    ),
};
const op = <T extends string>(name: T, description: string) =>
  z.literal(name).describe(description);

const change = z
  .discriminatedUnion('op', [
    z.strictObject({
      op: op('insert', 'Adds blocks'),
      ...place,
      blocks: z
        .array(block)
        .min(1)
        .max(MAX_BLOCKS)
        .describe('The new blocks, in order'),
    }),
    z.strictObject({
      op: op(
        'replace',
        'Puts a new block in place of one. It keeps its id and what is indented under it.'
      ),
      id: blockId.describe('The block to replace'),
      block,
    }),
    z.strictObject({
      op: op('move', 'Moves a block, with what is indented under it'),
      id: blockId.describe('The block to move'),
      ...place,
    }),
    z.strictObject({
      op: op('delete', 'Deletes one block'),
      id: blockId.describe('The block to delete'),
    }),
  ])
  .describe('One change to the blocks');

const listEssaysTool = defineTool({
  name: 'list_essays',
  title: 'List essays',
  description:
    'Lists the essays whose drafts this person can open, with their role: admin, owner, editor or viewer. A viewer cannot change the draft.',
  annotations: { readOnlyHint: true, openWorldHint: false },
  inputSchema: z.strictObject({}),
  run: async (_, { db, actor }) => ({
    essays: (await listEssays(db, actor)).map(({ url, role, ...essay }) => ({
      ...essay,
      role: role?.toLowerCase(),
      publicUrl: essay.isPublished ? getSiteUrl(getPageUrl(url)) : undefined,
      draftUrl: getDraftUrl(essay.id),
    })),
  }),
});

const getEssayTool = defineTool({
  name: 'get_essay',
  title: 'Get an essay',
  description:
    'Reads the draft of an essay as a list of blocks in reading order, with their ids, and the revision that edit_essay needs. A block with a parentId is indented under that block. The draft can differ from what readers see.',
  annotations: { readOnlyHint: true, openWorldHint: false },
  inputSchema: z.strictObject({ essayId }),
  run: async ({ essayId }, { db, actor }) => {
    const essay = await getEssayDraft({ db, viewer: actor, pageId: essayId });
    if (!essay) {
      throw new ServiceError(
        'NOT_FOUND',
        'This essay does not exist or was deleted'
      );
    }
    const { page, draft, revision, isChanged, access } = essay;
    return {
      id: page.id,
      title: page.title,
      description: page.description,
      role: access.role?.toLowerCase(),
      isPublished: page.isPublished,
      hasUnpublishedChanges: isChanged,
      draftUrl: getDraftUrl(page.id),
      revision,
      blocks: listBlocks(draft).map(formatPlacedBlock),
    };
  },
});

const createEssayTool = defineTool({
  name: 'create_essay',
  title: 'Create an essay',
  description:
    'Creates an empty essay that readers cannot see, owned by this person. Only for editors and admins of the site. Add its text with edit_essay. Show the person the title, description and address and wait for a yes first.',
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  inputSchema: z.strictObject({
    title: z.string().trim().min(1).max(300).describe('The title'),
    description: z
      .string()
      .trim()
      .max(2000)
      .describe('One or two sentences, shown under the title and in lists'),
    address: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .describe(
        'The last part of its link, such as book-of-mormon-translation for /essays/book-of-mormon-translation'
      ),
    reason,
  }),
  run: async ({ address, reason, ...input }, { db, actor }) => {
    // The same rules as on the website
    const { data: details, error } = essayDetailsSchema.safeParse({
      ...input,
      url: address,
    });
    if (error) {
      const [issue] = error.issues;
      throw new ServiceError('BAD_REQUEST', issue?.message ?? 'Not valid', [
        issue?.path[0] === 'url' ? 'address' : issue?.path[0] ?? 'title',
      ]);
    }
    const { id, changeId } = await createEssay({ db, actor, details, reason });
    return {
      status: 'draft_created',
      message:
        'The essay is empty, and readers cannot see it until an owner publishes it on the website.',
      essayId: id,
      revision: 0,
      changeId,
      draftUrl: getDraftUrl(id),
    };
  },
});

const editEssayTool = defineTool({
  name: 'edit_essay',
  title: 'Edit an essay',
  description:
    'Changes blocks in the draft of an essay, as one change. Every other block stays as it is. The changes run in order, and if one is wrong, none are saved. It never publishes. Show the person the new text and wait for a yes first.',
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false,
  },
  inputSchema: z.strictObject({
    essayId,
    revision: z
      .number()
      .int()
      .describe(
        'The revision from get_essay or the last edit. When the draft changed since, nothing is saved and the changed blocks are returned.'
      ),
    changes: z
      .array(change)
      .min(1)
      .max(MAX_CHANGES)
      .describe('The changes, in the order to make them'),
    reason,
  }),
  run: async ({ essayId, revision, changes, reason }, { db, actor }) => {
    try {
      const edited = await editEssayDraft({
        db,
        actor,
        pageId: essayId,
        revision,
        changes,
        reason,
      });
      return {
        status: edited.changeId ? 'draft_changed' : 'nothing_changed',
        message: edited.changeId
          ? NOT_PUBLISHED
          : 'The draft already was like this.',
        revision: edited.revision,
        insertedIds: edited.insertedIds,
        changeId: edited.changeId ?? undefined,
        changeUrl: edited.changeId
          ? getSiteUrl(getChangeUrl(edited.changeId))
          : undefined,
        draftUrl: getDraftUrl(essayId),
      };
    } catch (error) {
      if (!(error instanceof ServiceError) || error.code !== 'CONFLICT') {
        throw error;
      }
      const {
        revision: newRevision,
        blocks,
        changed,
      } = await getChangedBlocks({
        db,
        viewer: actor,
        pageId: essayId,
        since: revision,
      });
      const ids = new Set(listBlocks(blocks).map(({ block }) => block.id));
      const named = changes.flatMap((change) => [
        ...('id' in change ? [change.id] : []),
        ...('after' in change ? [change.after, change.parentId] : []),
      ]);
      return {
        status: 'out_of_date',
        message:
          'Nothing was saved, because the draft changed since that revision. Check your changes against these blocks, then send them again with the new revision.',
        revision: newRevision,
        changedBlocks: changed.map((placed) => ({
          after: placed.after,
          ...formatPlacedBlock(placed),
        })),
        /** Blocks that the changes name and that are gone */
        missingIds: named.filter((id) => id && !ids.has(id)),
      };
    }
  },
});

export const ESSAY_TOOLS: Tool[] = [
  listEssaysTool,
  getEssayTool,
  createEssayTool,
  editEssayTool,
];
