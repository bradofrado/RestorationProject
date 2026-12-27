import { describe, expect, test } from 'vitest';
import { prisma } from '~/server/db';
import {
  editAsClaude,
  readChanges,
  readLastChange,
  readStoredValues,
} from '../fixtures/changes';
import { createDocument, readEssays, seedEssay } from '../fixtures/essays';
import {
  readEvent,
  readTimeline,
  seedEvent,
  seedTopic,
} from '../fixtures/events';
import { as, refusal } from '../support/client';
import { EDITORS, NOT_EDITORS } from '../support/refused';
import { revalidated } from '../support/revalidated';
import { KINDS, PUBLISHING } from './kinds';

const { timeline, page, history } = as('edit');

/** Makes a change, and returns its id in the log */
const record = async (change: Promise<unknown>) => {
  await change;
  return (await readLastChange()).id;
};
const undo = async (id: string) => {
  const { changeId } = await history.undoChange.mutate(id);
  if (!changeId) throw new Error('The undo was not recorded');
  return changeId;
};

describe.each(KINDS)('$name', ({ prepare, op, type, summary }) => {
  test('can be undone, redone and undone again', async () => {
    const change = await prepare();
    const before = await readStoredValues();
    const id = await record(change());
    const after = await readStoredValues();
    expect(after).not.toEqual(before);

    const undoId = await undo(id);
    const undone = await readStoredValues();
    if (op === 'create') {
      // Rows are never removed
      expect(
        [...undone.events, ...undone.topics, ...undone.essays].filter(
          ({ isDeleted }) => isDeleted
        )
      ).toHaveLength(1);
    } else {
      expect(undone).toEqual(before);
    }
    expect(await readLastChange()).toMatchObject({
      id: undoId,
      undoesId: id,
      action: 'undo',
      summary: `undid: ${summary}`,
      entries: [{ entityType: type }],
    });

    const redoId = await undo(undoId);
    expect(await readStoredValues()).toEqual(after);
    expect(await readLastChange()).toMatchObject({
      undoesId: undoId,
      action: 'redo',
      summary: `redid: ${summary}`,
    });

    await undo(redoId);
    expect(await readStoredValues()).toEqual(undone);
    expect((await readLastChange()).summary).toBe(`undid: ${summary}`);
  });

  test('can only be undone once', async () => {
    const id = await record((await prepare())());
    await undo(id);
    const before = await readStoredValues();
    const changes = await readChanges();
    expect(await refusal(history.undoChange.mutate(id))).toEqual({
      code: 'CONFLICT',
      message: 'This change was already undone',
    });
    expect(await readStoredValues()).toEqual(before);
    expect(await readChanges()).toEqual(changes);
  });

  test.each(NOT_EDITORS)('cannot be undone by someone %s', async (visitor) => {
    const id = await record((await prepare())());
    const before = await readStoredValues();
    revalidated.clear();
    const isEssay = type.startsWith('essay');
    expect(await refusal(as(visitor).history.undoChange.mutate(id))).toEqual(
      visitor !== 'user'
        ? { code: 'UNAUTHORIZED', message: 'UNAUTHORIZED' }
        : isEssay
        ? { code: 'FORBIDDEN', message: 'You do not have access to this essay' }
        : {
            code: 'UNAUTHORIZED',
            message: 'Only editors and admins can do this',
          }
    );
    expect(await readStoredValues()).toEqual(before);
    expect(await readChanges()).toHaveLength(1);
    expect(revalidated.size).toBe(0);
  });

  test('stays undone when the log entry of a redo fails', async () => {
    const undoId = await undo(await record((await prepare())()));
    const before = await readStoredValues();
    await prisma.$executeRaw`ALTER TABLE "ChangeEntry" ADD CONSTRAINT "fails" CHECK ("seq" < 0) NOT VALID`;
    try {
      await expect(undo(undoId)).rejects.toThrow();
    } finally {
      await prisma.$executeRaw`ALTER TABLE "ChangeEntry" DROP CONSTRAINT "fails"`;
    }
    expect(await readStoredValues()).toEqual(before);
    expect(await readChanges()).toHaveLength(2);
  });
});

test.each(PUBLISHING)('$name cannot be undone', async ({ prepare }) => {
  const id = await record((await prepare())());
  const before = await readStoredValues();
  expect(await refusal(history.undoChange.mutate(id))).toEqual({
    code: 'BAD_REQUEST',
    message:
      'Publishing cannot be undone. Restore the version you want, then publish it',
  });
  expect(await readStoredValues()).toEqual(before);
  expect((await history.getChange.query(id)).undo).toEqual({ type: 'never' });
});

test.each(EDITORS)(
  'the role %s can undo a change by someone else',
  async (role) => {
    const { id } = await seedEvent();
    const other = role === 'edit' ? 'admin' : 'edit';
    const changeId = await record(as(other).timeline.deleteTimeline.mutate(id));
    await as(role).history.undoChange.mutate(changeId);
    expect(await readEvent(id)).toMatchObject({ isDeleted: false, version: 2 });
    expect(await readLastChange()).toMatchObject({ authorId: `test-${role}` });
  }
);

describe('when something changed since', () => {
  /** Refused, with these later changes in the message and in the details */
  const expectBlocked = async (id: string, summaries: string[]) => {
    const before = await readStoredValues();
    const changes = await readChanges();
    const list = summaries.map((summary) => `Test edit ${summary}`).join('; ');
    expect(await refusal(history.undoChange.mutate(id))).toEqual({
      code: 'CONFLICT',
      message: `This cannot be undone, because it was changed since${
        list && `: ${list}`
      }`,
    });
    expect(await readStoredValues()).toEqual(before);
    expect(await readChanges()).toEqual(changes);
    expect((await history.getChange.query(id)).undo).toMatchObject({
      type: 'blocked',
      laterChanges: summaries.map((summary) => ({ summary })),
    });
  };

  test('an event is left alone, and only changes to the same fields are listed', async () => {
    const { id } = await seedEvent();
    const update = (version: number, fields: object) =>
      record(timeline.updateTimeline.mutate({ id, version, ...fields }));
    const first = await update(0, { text: 'First', subcategory: 'A' });
    await update(1, { x: 0.5, y: 0.5 });
    const second = await update(2, { text: 'Second' });
    await expectBlocked(first, ['changed the event “Second”']);

    // It works after undoing the later change
    await undo(second);
    await undo(first);
    expect(await readEvent(id)).toMatchObject({
      text: 'Joseph obtains the plates',
      subcategory: null,
      x: 0.5,
      y: 0.5,
    });
  });

  test('a new event that was edited stays', async () => {
    const event = await timeline.createTimeline.mutate({
      date: null,
      endDate: null,
      text: 'New',
      links: [],
      subcategory: null,
      x: null,
      y: null,
      mapImage: null,
      topicIds: [],
    });
    const { id } = await readLastChange();
    await timeline.updateTimeline.mutate({
      id: event.id,
      version: 0,
      text: 'Edited',
    });
    await expectBlocked(id, ['changed the event “Edited”']);
  });

  test('a topic is left alone', async () => {
    const { id } = await seedTopic();
    const first = await record(
      timeline.updateCategory.mutate({ id, version: 0, name: 'First' })
    );
    await timeline.updateCategory.mutate({ id, version: 1, name: 'Second' });
    await expectBlocked(first, ['changed the topic “Second”']);
  });

  test('the details of an essay are left alone', async () => {
    const { id: pageId } = await seedEssay();
    const rename = (title: string) =>
      record(
        page.updateEssayDetails.mutate({
          pageId,
          details: { title, description: 'About them', url: 'seer-stones' },
        })
      );
    const first = await rename('First');
    await rename('Second');
    await expectBlocked(first, ['changed the title of the essay “Second”']);
  });

  test('a new essay that was published stays', async () => {
    const { id: pageId } = await page.createEssay.mutate({
      title: 'New',
      description: '',
      url: 'new',
    });
    const { id } = await readLastChange();
    await page.publishEssay.mutate({ pageId, revision: 0 });
    await expectBlocked(id, ['published the essay “New”']);
  });

  test('a draft is left alone', async () => {
    const { id: pageId } = await seedEssay();
    await editAsClaude(pageId, 0, 'One');
    const { id } = await readLastChange();
    await editAsClaude(pageId, 1, 'Two');
    const before = await readEssays();
    expect(await refusal(history.undoChange.mutate(id))).toEqual({
      code: 'CONFLICT',
      message:
        'This cannot be undone, because it was changed since: Claude for Test edit edited the draft of the essay “Seer stones”',
    });
    expect(await readEssays()).toEqual(before);
  });

  test('a draft that someone typed in is left alone, though typing is not listed', async () => {
    const { id: pageId } = await seedEssay();
    await editAsClaude(pageId, 0, 'By Claude');
    const { id } = await readLastChange();
    await page.saveEssayDraft.mutate({
      pageId,
      revision: 1,
      document: createDocument('Typed'),
    });
    await expectBlocked(id, []);
  });

  test('a batch is refused as a whole', async () => {
    const topic = await seedTopic();
    const events = [await seedEvent(), await seedEvent()];
    const first = await record(
      timeline.updateTimeline.mutate({
        id: events[0]!.id,
        version: 0,
        topicIds: [topic.id],
      })
    );
    const second = await record(
      timeline.updateTimeline.mutate({
        id: events[1]!.id,
        version: 0,
        topicIds: [topic.id],
      })
    );
    // Makes one change of the two
    await prisma.changeEntry.updateMany({
      where: { changeId: second },
      data: { changeId: first, seq: 1 },
    });
    await prisma.change.delete({ where: { id: second } });

    await timeline.updateTimeline.mutate({
      id: events[1]!.id,
      version: 1,
      topicIds: [],
    });
    await expectBlocked(first, [
      'changed the event “Joseph obtains the plates”',
    ]);
  });
});

test('two people cannot undo a change at the same moment', async () => {
  const { id } = await seedEvent();
  const changeId = await record(timeline.deleteTimeline.mutate(id));
  const results = await Promise.allSettled(
    EDITORS.map((role) => as(role).history.undoChange.mutate(changeId))
  );
  expect(results.map(({ status }) => status).sort()).toEqual([
    'fulfilled',
    'rejected',
  ]);
  expect(results.find(({ status }) => status === 'rejected')).toMatchObject({
    reason: { message: 'This change was already undone' },
  });
  expect(await readChanges()).toHaveLength(2);
  expect(await readEvent(id)).toMatchObject({ isDeleted: false, version: 2 });
});

test('an essay does not get back an address that another essay has now', async () => {
  const { id: pageId } = await seedEssay();
  const change = await record(
    page.updateEssayDetails.mutate({
      pageId,
      details: { title: 'Seer stones', description: 'About them', url: 'new' },
    })
  );
  await seedEssay({ url: 'seer-stones' });
  const before = await readEssays();
  expect(await refusal(history.undoChange.mutate(change))).toEqual({
    code: 'BAD_REQUEST',
    message: 'Another essay, maybe a deleted one, already has this address',
  });
  expect(await readEssays()).toEqual(before);
  expect(await readChanges()).toHaveLength(1);
});

test('a topic does not get back a name that another topic has now', async () => {
  const { id } = await seedTopic();
  const change = await record(
    timeline.updateCategory.mutate({ id, version: 0, name: 'Plates' })
  );
  await seedTopic({ name: 'Translation' });
  const before = await readTimeline();
  expect(await refusal(history.undoChange.mutate(change))).toEqual({
    code: 'BAD_REQUEST',
    message: 'Another topic, maybe a deleted one, already has this name',
  });
  expect(await readTimeline()).toEqual(before);
});

test('a change that does not exist, or was only suggested', async () => {
  const { id } = await seedEvent();
  const changeId = await record(timeline.deleteTimeline.mutate(id));
  await prisma.change.update({
    where: { id: changeId },
    data: { status: 'PENDING' },
  });
  for (const id of ['none', changeId]) {
    expect(await refusal(history.undoChange.mutate(id))).toEqual({
      code: 'NOT_FOUND',
      message: 'This change does not exist',
    });
  }
  expect(await readEvent(id)).toMatchObject({ isDeleted: true });
});

test('an undo revalidates the pages that show it', async () => {
  await seedEssay({ url: 'live', published: [] });
  const { id } = await seedEvent();
  const event = await record(timeline.deleteTimeline.mutate(id));
  revalidated.clear();
  await undo(event);
  expect(revalidated).toEqual(
    new Set(['/', '/timeline', '/sources', '/map', '/essays/live'])
  );

  const { id: pageId } = await seedEssay();
  const essay = await record(
    page.updateEssayDetails.mutate({
      pageId,
      details: { title: 'New', description: '', url: 'new' },
    })
  );
  revalidated.clear();
  await undo(essay);
  expect(revalidated).toEqual(
    new Set(['/', '/essays', '/timeline', '/essays/new', '/essays/seer-stones'])
  );
});

test('undoing an edit of a draft stops an open editor from saving over it', async () => {
  const { id: pageId } = await seedEssay();
  const change = await record(editAsClaude(pageId, 0, 'By Claude'));
  await undo(change);
  expect(
    await refusal(
      page.saveEssayDraft.mutate({
        pageId,
        revision: 1,
        document: createDocument('Typed'),
      })
    )
  ).toMatchObject({ code: 'CONFLICT' });
});
