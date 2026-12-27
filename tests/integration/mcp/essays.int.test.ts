import { beforeEach, describe, expect, test } from 'vitest';
import { prisma } from '~/server/db';
import { CUSTOM_COMPONENT_OPTIONS } from '~/utils/components/blocks/custom/custom-names';
import { type EssayDocumentBlock } from '~/utils/essay-document/schema';
import { readChanges, readLastChange } from '../fixtures/changes';
import { createDocument, readEssays, seedEssay } from '../fixtures/essays';
import { seedEvent, seedTopic } from '../fixtures/events';
import { type Person, seedEssayPeople } from '../fixtures/users';
import { as } from '../support/client';
import { claudeFor } from '../support/mcp';
import { revalidated } from '../support/revalidated';

const LINK = 'https://example.com/source';
const PEOPLE: Person[] = [
  'user',
  'outsider',
  'viewer',
  'editor',
  'owner',
  'admin',
];
const NO_ACCESS = 'You do not have access to this essay';

const paragraph = (
  id: string,
  text: string,
  children: EssayDocumentBlock[] = []
): EssayDocumentBlock => ({
  id,
  type: 'paragraph',
  props: {},
  content: [{ type: 'text', text, styles: {} }],
  children,
});

let essayId: string;
beforeEach(async () => {
  ({ id: essayId } = await seedEssay({
    ownerIds: [],
    draft: [
      ...createDocument('Draft', LINK),
      paragraph('b', 'Second', [paragraph('b1', 'Indented')]),
      paragraph('c', 'Third'),
    ],
  }));
  await seedEssayPeople(essayId);
});

const { ask, refusal } = claudeFor('editor');
const write = (text: string, more: object = {}) => ({
  type: 'paragraph',
  text,
  ...more,
});
const createEdit = (...changes: object[]) => ({
  essayId,
  revision: 0,
  changes,
  reason: 'Clearer',
});
const edit = (...changes: object[]) =>
  ask<{ status: string; revision: number; insertedIds: string[] }>(
    'edit_essay',
    createEdit(...changes)
  );
const readDraft = async () =>
  (await readEssays()).find(({ id }) => id === essayId)!.document!;

const expectNoChange = async <T>(run: () => Promise<T>) => {
  const before = [await readEssays(), await readChanges()];
  const result = await run();
  expect([await readEssays(), await readChanges()]).toEqual(before);
  return result;
};

describe('who can use the tools', () => {
  test.each(PEOPLE)('list_essays and get_essay, for %s', async (person) => {
    const claude = claudeFor(person);
    const canRead = ['viewer', 'editor', 'owner', 'admin'].includes(person);
    expect(await claude.ask('list_essays')).toMatchObject({
      essays: canRead ? [{ id: essayId, role: person }] : [],
    });
    if (canRead) {
      expect(await claude.ask('get_essay', { essayId })).toMatchObject({
        role: person,
        revision: 0,
      });
    } else {
      expect(await claude.refusal('get_essay', { essayId })).toBe(NO_ACCESS);
    }
  });

  test.each(PEOPLE)('edit_essay, for %s', async (person) => {
    const claude = claudeFor(person);
    const input = createEdit({ op: 'delete', id: 'c' });
    if (['editor', 'owner', 'admin'].includes(person)) {
      expect(await claude.ask('edit_essay', input)).toMatchObject({
        status: 'draft_changed',
      });
      return;
    }
    // Also when out of date, which otherwise answers with blocks
    for (const revision of [0, 5]) {
      expect(
        await expectNoChange(() =>
          claude.refusal('edit_essay', { ...input, revision })
        )
      ).toBe(
        person === 'viewer'
          ? 'You can read this essay, but not change it'
          : NO_ACCESS
      );
    }
  });

  test.each(PEOPLE)('create_essay, for %s', async (person) => {
    const claude = claudeFor(person);
    const input = {
      title: 'New',
      description: 'About it',
      address: 'new',
      reason: 'It was missing',
    };
    if (!['outsider', 'admin'].includes(person)) {
      expect(
        await expectNoChange(() => claude.refusal('create_essay', input))
      ).toBe('Only editors and admins can do this');
      return;
    }
    const created = await claude.ask('create_essay', input);
    expect(created).toMatchObject({ status: 'draft_created', revision: 0 });
    expect(await readLastChange()).toMatchObject({
      id: created.changeId,
      via: 'MCP',
      reason: 'It was missing',
      action: 'essay.create',
    });
    expect(
      await prisma.essayMember.findMany({
        where: { pageId: created.essayId as string },
      })
    ).toMatchObject([{ userId: `test-${person}`, role: 'OWNER' }]);
    // It can be filled right away
    expect(
      await claude.ask('edit_essay', {
        essayId: created.essayId,
        revision: 0,
        changes: [{ op: 'insert', after: null, blocks: [write('First')] }],
        reason: 'Its text',
      })
    ).toMatchObject({ status: 'draft_changed', revision: 1 });
  });

  test('an address that is taken or wrong', async () => {
    const create = (address: string) =>
      expectNoChange(() =>
        claudeFor('admin').refusal('create_essay', {
          title: 'New',
          description: '',
          address,
          reason: 'It was missing',
        })
      );
    expect(await create('seer-stones')).toContain('already has this address');
    expect(await create('a/b')).toContain('address: ');
  });

  test('list_changes and undo_change show nothing of an essay', async () => {
    const { changeId } = await ask<{ changeId: string }>(
      'edit_essay',
      createEdit({ op: 'delete', id: 'c' })
    );
    for (const person of PEOPLE) {
      const claude = claudeFor(person);
      const { answer, refusal } = await claude.call('list_changes');
      expect(JSON.stringify([answer, refusal])).not.toContain('Seer stones');
      const undo = await expectNoChange(() =>
        claude.call('undo_change', { changeId, confirm: true })
      );
      expect(undo.refusal, person).toBeDefined();
      expect(undo.refusal, person).not.toContain('Seer stones');
    }
  });
});

test('get_essay gives the blocks in reading order, in the text format', async () => {
  expect(await ask('get_essay', { essayId })).toMatchObject({
    title: 'Seer stones',
    isPublished: false,
    hasUnpublishedChanges: true,
    draftUrl: `https://witnesses.test/edit/essays?id=${essayId}`,
    blocks: [
      {
        id: 'a',
        type: 'paragraph',
        text: 'Draft[^1]',
        footnotes: [{ link: LINK }],
      },
      { id: 'b', text: 'Second' },
      { id: 'b1', parentId: 'b', text: 'Indented' },
      { id: 'c', text: 'Third' },
    ],
  });
});

describe('edit_essay', () => {
  test('changes only the named blocks, as one recorded change', async () => {
    const [a] = createDocument('Draft', LINK);
    const { insertedIds, ...answer } = await edit(
      { op: 'insert', after: 'a', blocks: [write('**New**')] },
      { op: 'replace', id: 'b', block: write('Changed') },
      { op: 'move', id: 'c', after: null }
    );
    expect(answer).toMatchObject({ status: 'draft_changed', revision: 1 });
    expect(insertedIds).toHaveLength(1);
    const after = [
      paragraph('c', 'Third'),
      a,
      {
        ...paragraph(insertedIds[0]!, 'New'),
        content: [{ type: 'text', text: 'New', styles: { bold: true } }],
      },
      paragraph('b', 'Changed', [paragraph('b1', 'Indented')]),
    ];
    expect(await readDraft()).toMatchObject({ draft: after, revision: 1 });
    expect(await readChanges()).toMatchObject([
      {
        action: 'essay.edit',
        via: 'MCP',
        clientName: 'Claude',
        reason: 'Clearer',
        authorId: 'test-editor',
        entries: [{ entityType: 'essayDraft', after: { draft: after } }],
      },
    ]);
  });

  test('says when nothing changed', async () => {
    expect(
      await expectNoChange(() =>
        edit({ op: 'replace', id: 'c', block: write('Third') })
      )
    ).toMatchObject({ status: 'nothing_changed', revision: 0 });
  });

  test('gives the changed blocks when someone typed since', async () => {
    const { page } = as('owner');
    const { draft } = (await page.getEssayDraft.query(essayId))!;
    await page.saveEssayDraft.mutate({
      pageId: essayId,
      revision: 0,
      // Changes the second block, and removes the third
      document: [
        draft[0]!,
        paragraph('b', 'Typed', [paragraph('b1', 'Indented')]),
      ],
    });
    const outOfDate = await expectNoChange(() =>
      edit(
        { op: 'replace', id: 'b', block: write('By Claude') },
        { op: 'delete', id: 'c' }
      )
    );
    expect(outOfDate).toMatchObject({
      status: 'out_of_date',
      revision: 1,
      changedBlocks: [{ id: 'b', text: 'Typed' }],
      missingIds: ['c'],
    });
    expect(outOfDate).toHaveProperty('changedBlocks.length', 1);

    // The answer has all that Claude needs to try again
    expect(
      await ask('edit_essay', {
        ...createEdit({ op: 'replace', id: 'b', block: write('By Claude') }),
        revision: outOfDate.revision,
      })
    ).toMatchObject({ status: 'draft_changed', revision: 2 });
  });

  test('two edits at the same moment do not lose one', async () => {
    const answers = await Promise.all([
      edit({ op: 'replace', id: 'b', block: write('One') }),
      edit({ op: 'replace', id: 'c', block: write('Two') }),
    ]);
    expect(answers.map(({ status }) => status).sort()).toEqual([
      'draft_changed',
      'out_of_date',
    ]);
    expect(await readChanges()).toHaveLength(1);
  });

  test('a new footnote needs a quote, which is kept with the change', async () => {
    const link = 'https://example.com/new';
    const insert = (footnote: object) => ({
      op: 'insert',
      after: null,
      blocks: [write('A[^1]', { footnotes: [{ link, ...footnote }] })],
    });
    expect(
      await expectNoChange(() => refusal('edit_essay', createEdit(insert({}))))
    ).toContain(
      'changes.0.blocks.0.footnotes.0: The new footnote with the link'
    );
    await edit(insert({ quote: 'The passage' }));
    expect((await readLastChange()).entries).toMatchObject([
      { evidence: { quotes: [{ link, quote: 'The passage' }] } },
    ]);
  });

  test('a footnote that was there needs none, but a second one does', async () => {
    const cite = { footnotes: [{ link: LINK, note: 'Page 4' }] };
    expect(
      await expectNoChange(() =>
        refusal(
          'edit_essay',
          createEdit({ op: 'replace', id: 'c', block: write('C[^1]', cite) })
        )
      )
    ).toContain('needs a quote');
    expect(
      await edit(
        { op: 'replace', id: 'a', block: write('Without') },
        { op: 'replace', id: 'c', block: write('C[^1]', cite) }
      )
    ).toMatchObject({ status: 'draft_changed' });
  });

  test('checks the topics, events, images and names of blocks', async () => {
    const topic = await seedTopic();
    const other = await seedTopic({ name: 'Plates' });
    const deleted = await seedTopic({ name: 'Gone', isDeleted: true });
    const event = await seedEvent({ topicIds: [topic.id] });
    const insert = (block: object) => ({
      op: 'insert',
      after: null,
      blocks: [block],
    });
    const timeline = (topicId: number, eventIds: 'all' | number[]) =>
      insert({ type: 'timeline', topicId, eventIds });
    const image = (url: string) =>
      insert({ type: 'essayImage', url, alt: '', height: 300 });

    for (const [change, message] of [
      [timeline(99, 'all'), 'There is no topic 99'],
      [timeline(deleted.id, 'all'), `There is no topic ${deleted.id}`],
      [timeline(other.id, [event.id]), `There is no event ${event.id}`],
      [image('javascript:alert(1)'), 'must start with https://'],
      [image('//evil.example/a.png'), 'must start with https://'],
      [insert({ type: 'custom', name: 'Nothing' }), 'There is no custom block'],
      [insert(write('[a](javascript:alert)')), 'javascript:alert'],
    ] as const) {
      expect(
        await expectNoChange(() => refusal('edit_essay', createEdit(change)))
      ).toContain(message);
    }
    expect(
      await edit(
        timeline(topic.id, [event.id]),
        timeline(other.id, 'all'),
        image('/images/a.png'),
        insert({ type: 'custom', name: CUSTOM_COMPONENT_OPTIONS[0] })
      )
    ).toMatchObject({ status: 'draft_changed' });
  });

  test('saves nothing when one of the changes is wrong', async () => {
    const good = { op: 'delete', id: 'c' };
    for (const [change, message] of [
      [{ op: 'delete', id: 'x' }, 'changes.1.id: There is no block "x"'],
      [{ op: 'delete', id: 'b' }, 'changes.1.id: 1 blocks are indented'],
      [
        { op: 'replace', id: 'a', block: write('**a') },
        'changes.1.block.text: Bold or italic is not closed',
      ],
    ] as const) {
      expect(
        await expectNoChange(() =>
          refusal('edit_essay', createEdit(good, change))
        )
      ).toContain(message);
    }
  });

  test('refuses an essay that is gone', async () => {
    await as('owner').page.deletePage.mutate(essayId);
    for (const [name, input] of [
      ['get_essay', { essayId }],
      ['edit_essay', createEdit({ op: 'delete', id: 'c' })],
    ] as const) {
      expect(await expectNoChange(() => refusal(name, input))).toContain(
        'does not exist or was deleted'
      );
    }
  });

  test('is undone on the website', async () => {
    const before = (await readDraft()).draft;
    await edit({ op: 'delete', id: 'c' });
    await as('editor').history.undoChange.mutate((await readLastChange()).id);
    expect(await readDraft()).toMatchObject({ draft: before, revision: 2 });
  });
});

test('no tool changes what readers see', async () => {
  await as('owner').page.publishEssay.mutate({ pageId: essayId, revision: 0 });
  const { id: publishing } = await readLastChange();
  const { published, publishedAt } = await readDraft();
  revalidated.clear();

  const claude = claudeFor('admin');
  await claude.ask('edit_essay', createEdit({ op: 'delete', id: 'c' }));
  const created = await claude.ask('create_essay', {
    title: 'New',
    description: '',
    address: 'new',
    reason: 'It was missing',
  });
  await claude.refusal('undo_change', { changeId: publishing, confirm: true });
  await claude.refusal('undo_change', {
    changeId: created.changeId,
    confirm: true,
  });

  expect(await readDraft()).toMatchObject({ published, publishedAt });
  expect(
    (await readEssays()).map(({ url, isPublished }) => [url, isPublished])
  ).toEqual([
    ['new', false],
    ['seer-stones', true],
  ]);
  expect(revalidated.size).toBe(0);
  // Fields that ask for it are refused, since every tool names its fields
  for (const [name, input] of [
    ['edit_essay', createEdit({ op: 'publish', id: 'a' })],
    [
      'edit_essay',
      { ...createEdit({ op: 'delete', id: 'a' }), isPublished: true },
    ],
  ] as const) {
    await expectNoChange(() => claude.call(name, input).catch(() => null));
  }
});
