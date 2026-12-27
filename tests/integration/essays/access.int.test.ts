import { beforeEach, describe, expect, test, vi } from 'vitest';
import EssayPage, {
  generateMetadata,
} from '~/app/(layout)/essays/[pageId]/page';
import { prisma } from '~/server/db';
import { editAsClaude, readChanges } from '../fixtures/changes';
import {
  createDocument,
  readAccess,
  readEssays,
  seedEssay,
} from '../fixtures/essays';
import { seedTopic } from '../fixtures/events';
import {
  getClerkId,
  type Person,
  readUsers,
  seedEssayPeople,
} from '../fixtures/users';
import { as, refusal, type Visitor } from '../support/client';
import { fakeClerk, requestClerkId } from '../support/fake-clerk';
import { revalidated } from '../support/revalidated';

// Only React's server build has it, which Next.js uses for pages
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  cache: <T>(load: T) => load,
}));

const SECRET = 'Only in the draft';
const VISITORS: Visitor[] = [
  'signed out',
  'user',
  'outsider',
  'viewer',
  'editor',
  'owner',
  'admin',
];
const CAN_READ: Visitor[] = ['viewer', 'editor', 'owner', 'admin'];
const CAN_EDIT: Visitor[] = ['editor', 'owner', 'admin'];
const CAN_MANAGE: Visitor[] = ['owner', 'admin'];

const REFUSALS = {
  none: 'You do not have access to this essay',
  edit: 'You can read this essay, but not change it',
  manage: 'Only an owner of this essay or an admin can do this',
};

let pageId: string;
/** Of an edit by Claude, and of a change to the title */
let draftChange: string;
let draftEntry: string;
let titleChange: string;
let inviteId: string;

beforeEach(async () => {
  ({ id: pageId } = await seedEssay({ title: 'Old title', ownerIds: [] }));
  await seedEssayPeople(pageId);
  await as('owner').page.updateEssayDetails.mutate({
    pageId,
    details: {
      title: 'Hidden title',
      description: 'About them',
      url: 'seer-stones',
    },
  });
  // Claude edits as the site editor `test-edit`, who leaves again
  const member = { pageId, userId: 'test-edit' };
  await prisma.essayMember.create({ data: { ...member, role: 'EDITOR' } });
  await editAsClaude(pageId, 0, SECRET);
  await prisma.essayMember.delete({ where: { pageId_userId: member } });
  const [title, draft] = await readChanges();
  titleChange = title!.id;
  draftChange = draft!.id;
  draftEntry = draft!.entries[0]!.id;

  await as('owner').essayPeople.invite.mutate({
    pageId,
    email: 'friend@example.com',
    role: 'VIEWER',
  });
  inviteId = (await readAccess()).invites[0]!.id;
  revalidated.clear();
});

type Api = ReturnType<typeof as>;
const details = { title: 'New', description: '', url: 'new' };

/** Every procedure for one essay */
const PROCEDURES: [
  name: string,
  allowed: Visitor[],
  need: 'none' | 'edit' | 'manage',
  run: (api: Api) => Promise<unknown>
][] = [
  [
    'getEssayDraft',
    CAN_READ,
    'none',
    (x) => x.page.getEssayDraft.query(pageId),
  ],
  [
    'checkEssayRevision',
    CAN_READ,
    'none',
    (x) => x.page.checkEssayRevision.query({ pageId, revision: 0 }),
  ],
  [
    'saveEssayDraft',
    CAN_EDIT,
    'edit',
    (x) =>
      x.page.saveEssayDraft.mutate({
        pageId,
        revision: 1,
        document: createDocument('Typed'),
      }),
  ],
  [
    'restoreEssayVersion',
    CAN_EDIT,
    'edit',
    (x) =>
      x.history.restoreEssayVersion.mutate({
        entryId: draftEntry,
        side: 'before',
      }),
  ],
  [
    'undoChange of a draft',
    CAN_EDIT,
    'edit',
    (x) => x.history.undoChange.mutate(draftChange),
  ],
  [
    'undoChange of the details',
    CAN_MANAGE,
    'manage',
    (x) => x.history.undoChange.mutate(titleChange),
  ],
  [
    'publishEssay',
    CAN_MANAGE,
    'manage',
    (x) => x.page.publishEssay.mutate({ pageId, revision: 1 }),
  ],
  [
    'unpublishEssay',
    CAN_MANAGE,
    'manage',
    (x) => x.page.unpublishEssay.mutate(pageId),
  ],
  [
    'updateEssayDetails',
    CAN_MANAGE,
    'manage',
    (x) => x.page.updateEssayDetails.mutate({ pageId, details }),
  ],
  ['deletePage', CAN_MANAGE, 'manage', (x) => x.page.deletePage.mutate(pageId)],
  [
    'essayPeople.list',
    CAN_MANAGE,
    'manage',
    (x) => x.essayPeople.list.query(pageId),
  ],
  [
    'essayPeople.invite',
    CAN_MANAGE,
    'manage',
    (x) =>
      x.essayPeople.invite.mutate({
        pageId,
        email: 'other@example.com',
        role: 'EDITOR',
      }),
  ],
  [
    'essayPeople.revokeInvite',
    CAN_MANAGE,
    'manage',
    (x) => x.essayPeople.revokeInvite.mutate({ pageId, inviteId }),
  ],
  [
    'essayPeople.changeRole',
    CAN_MANAGE,
    'manage',
    (x) =>
      x.essayPeople.changeRole.mutate({
        pageId,
        userId: 'test-viewer',
        role: 'EDITOR',
      }),
  ],
  [
    'essayPeople.remove',
    CAN_MANAGE,
    'manage',
    (x) => x.essayPeople.remove.mutate({ pageId, userId: 'test-viewer' }),
  ],
];

const readEverything = async () => [
  await readEssays(),
  await readAccess(),
  await readChanges(),
  await readUsers(),
];

describe.each(PROCEDURES)('%s', (_, allowed, need, run) => {
  test.each(allowed)('works for %s', async (visitor) => {
    await run(as(visitor));
  });

  const refused = VISITORS.filter((visitor) => !allowed.includes(visitor));
  test.each(refused)('refuses %s, and writes nothing', async (visitor) => {
    const before = await readEverything();
    expect(await refusal(run(as(visitor)))).toEqual(
      visitor === 'signed out'
        ? { code: 'UNAUTHORIZED', message: 'UNAUTHORIZED' }
        : {
            code: 'FORBIDDEN',
            message: REFUSALS[CAN_READ.includes(visitor) ? need : 'none'],
          }
    );
    expect(await readEverything()).toEqual(before);
    expect(revalidated.size).toBe(0);
  });
});

describe('createEssay', () => {
  test.each(['edit', 'admin'] as const)(
    'makes %s the owner, who can invite others',
    async (role) => {
      const { id } = await as(role).page.createEssay.mutate(details);
      expect((await as(role).essayPeople.list.query(id)).members).toEqual([
        {
          id: `test-${role}`,
          name: `Test ${role}`,
          email: `${role}@example.com`,
          role: 'OWNER',
        },
      ]);
    }
  );

  // An owner of one essay is not an editor of the site
  test.each(['signed out', 'user', 'owner', 'editor', 'viewer'] as const)(
    'refuses %s',
    async (visitor) => {
      const before = await readEverything();
      expect(
        await refusal(as(visitor).page.createEssay.mutate(details))
      ).toEqual({
        code: 'UNAUTHORIZED',
        message:
          visitor === 'signed out'
            ? 'UNAUTHORIZED'
            : 'Only editors and admins can do this',
      });
      expect(await readEverything()).toEqual(before);
    }
  );
});

test('getEssays lists the essays that someone can open, with their role', async () => {
  const other = await seedEssay({ url: 'other', title: 'Other' });
  await seedEssay({ url: 'gone', title: 'Gone', isDeleted: true });
  for (const [person, expected] of [
    ['user', []],
    ['outsider', []],
    ['viewer', [{ id: pageId, role: 'VIEWER' }]],
    ['editor', [{ id: pageId, role: 'EDITOR' }]],
    ['owner', [{ id: pageId, role: 'OWNER' }]],
    ['edit', [{ id: other.id, role: 'OWNER' }]],
    [
      'admin',
      [
        { id: pageId, role: 'ADMIN' },
        { id: other.id, role: 'ADMIN' },
      ],
    ],
  ] as const) {
    const essays = await as(person).page.getEssays.query();
    expect(essays, person).toMatchObject(expected);
    expect(essays, person).toHaveLength(expected.length);
  }
  expect(await refusal(as('signed out').page.getEssays.query())).toEqual({
    code: 'UNAUTHORIZED',
    message: 'UNAUTHORIZED',
  });
});

describe('a draft is only shown to people with access', () => {
  /** Opens the page of the essay, and gives everything that it renders */
  const open = async (visitor: Visitor, search: { preview?: string } = {}) => {
    const props = {
      params: Promise.resolve({ pageId: 'seer-stones' }),
      searchParams: Promise.resolve(search),
    };
    return requestClerkId.run(
      visitor === 'signed out' ? null : getClerkId(visitor),
      async () => {
        try {
          return JSON.stringify([
            await generateMetadata(props),
            await (EssayPage as (props: object) => Promise<unknown>)(props),
          ]);
        } catch (error) {
          return (error as { digest?: string }).digest ?? String(error);
        }
      }
    );
  };

  test.each(VISITORS)('on the page of the essay, for %s', async (visitor) => {
    const canRead = CAN_READ.includes(visitor);
    for (const search of [{}, { preview: '' }]) {
      const shown = await open(visitor, search);
      if (canRead) expect(shown).toContain(SECRET);
      else expect(shown).toContain('404');
      expect(shown.includes('Hidden title')).toBe(canRead);
    }

    await as('owner').page.publishEssay.mutate({ pageId, revision: 1 });
    await as('owner').page.saveEssayDraft.mutate({
      pageId,
      revision: 1,
      document: createDocument('Newer draft'),
    });
    expect(await open(visitor)).toContain(SECRET);
    expect(await open(visitor)).not.toContain('Newer draft');
    expect((await open(visitor, { preview: '' })).includes('Newer draft')).toBe(
      canRead
    );
  });

  test.each(VISITORS)('through any query, for %s', async (visitor) => {
    // A topic that names the essay shows up in the history of the timeline
    const topic = await seedTopic();
    await as('admin').timeline.updateCategory.mutate({
      id: topic.id,
      version: 0,
      pageId,
    });
    const topicChange = (await readChanges()).pop()!.id;

    const api = as(visitor);
    const answers = await Promise.all(
      [
        api.page.getPages.query(),
        api.page.getPageNames.query(),
        api.page.getEssays.query(),
        api.page.getEssayDraft.query(pageId),
        api.page.checkEssayRevision.query({ pageId, revision: 0 }),
        api.timeline.getCategories.query({}),
        api.history.getChanges.query({}),
        api.history.getChanges.query({ type: 'essay', itemId: pageId }),
        api.history.getChanges.query({ id: draftChange }),
        api.history.getChange.query(draftChange),
        api.history.getChange.query(titleChange),
        api.history.getChange.query(topicChange),
        api.history.getAuthors.query(),
      ].map((answer) => answer.catch((error: Error) => error.message))
    );
    const text = JSON.stringify(answers);
    const canRead = CAN_READ.includes(visitor);
    for (const secret of [SECRET, 'Hidden title', 'Old title', 'seer-stones']) {
      expect(text.includes(secret), secret).toBe(canRead);
    }
  });

  test('and not to someone who was removed', async () => {
    await as('owner').essayPeople.remove.mutate({
      pageId,
      userId: 'test-editor',
    });
    expect(
      await refusal(as('editor').page.getEssayDraft.query(pageId))
    ).toEqual({ code: 'FORBIDDEN', message: REFUSALS.none });
    expect(await open('editor')).toContain('404');
  });
});

describe('the history', () => {
  test('shows people with a role only the changes to their essays', async () => {
    const topic = await seedTopic();
    await as('edit').timeline.deleteCategory.mutate({
      id: topic.id,
      isDeleted: true,
    });
    const other = await seedEssay({ url: 'other', title: 'Other' });
    await as('edit').page.deletePage.mutate(other.id);

    const list = async (person: Person) =>
      (await as(person).history.getChanges.query({})).changes.map(
        ({ summary }) => summary
      );
    const ofEssay = [
      'edited the draft of the essay “Hidden title”',
      'changed the title of the essay “Hidden title”',
    ];
    const ofTopic = 'deleted the topic “Translation”';
    const ofOther = 'deleted the essay “Other”';
    expect(await list('viewer')).toEqual(ofEssay);
    expect(await list('outsider')).toEqual([ofTopic]);
    expect(await list('edit')).toEqual([ofOther, ofTopic]);
    expect(await list('admin')).toEqual([ofOther, ofTopic, ...ofEssay]);
  });

  test('offers only what someone may do', async () => {
    for (const [person, mayUndoDraft, mayUndoTitle] of [
      ['viewer', false, false],
      ['editor', true, false],
      ['owner', true, true],
      ['admin', true, true],
    ] as const) {
      const { history } = as(person);
      const draft = await history.getChange.query(draftChange);
      expect(draft, person).toMatchObject({
        mayUndo: mayUndoDraft,
        entries: [{ versions: mayUndoDraft ? ['before', 'after'] : [] }],
      });
      expect(await history.getChange.query(titleChange), person).toMatchObject({
        mayUndo: mayUndoTitle,
      });
    }
  });
});

describe('checkEssayRevision', () => {
  const check = (revision: number) =>
    as('viewer').page.checkEssayRevision.query({ pageId, revision });

  test('says when Claude saved a newer draft, and who asked it to', async () => {
    expect(await check(1)).toEqual({ isNewer: false });
    expect(await check(0)).toEqual({
      isNewer: true,
      updatedBy: 'Claude for Test edit',
    });
  });

  test('does not name Claude for what someone typed after it', async () => {
    await as('editor').page.saveEssayDraft.mutate({
      pageId,
      revision: 1,
      document: createDocument('Typed'),
    });
    expect(await check(1)).toEqual({ isNewer: true, updatedBy: undefined });
  });
});

describe('people of an essay', () => {
  const { essayPeople: owner } = as('owner');
  const change = (userId: string, role: 'OWNER' | 'EDITOR' | 'VIEWER') =>
    owner.changeRole.mutate({ pageId, userId, role });

  test('a new role works right away, and is in the log without emails', async () => {
    await change('test-viewer', 'OWNER');
    await as('viewer').page.publishEssay.mutate({ pageId, revision: 1 });
    await change('test-viewer', 'VIEWER');
    expect(
      await refusal(as('viewer').page.unpublishEssay.mutate(pageId))
    ).toMatchObject({ code: 'FORBIDDEN' });

    const log = (await prisma.logging.findMany()).map(({ message }) => message);
    expect(log).toContain(
      `ChangeEssayRole: ${pageId}, test-viewer from VIEWER to OWNER`
    );
    expect(log.join('\n')).not.toContain('@');
  });

  test('the last owner stays, unless an admin says otherwise', async () => {
    const before = await readAccess();
    const error = {
      code: 'BAD_REQUEST',
      message: 'An essay needs an owner. Make someone else an owner first',
    };
    expect(await refusal(change('test-owner', 'EDITOR'))).toEqual(error);
    expect(
      await refusal(owner.remove.mutate({ pageId, userId: 'test-owner' }))
    ).toEqual(error);
    expect(await readAccess()).toEqual(before);

    await as('admin').essayPeople.remove.mutate({
      pageId,
      userId: 'test-owner',
    });
    expect(
      await refusal(as('owner').page.getEssayDraft.query(pageId))
    ).toMatchObject({ code: 'FORBIDDEN' });
  });

  test('two owners cannot remove each other at the same moment', async () => {
    await change('test-editor', 'OWNER');
    await Promise.allSettled([
      owner.remove.mutate({ pageId, userId: 'test-editor' }),
      as('editor').essayPeople.remove.mutate({ pageId, userId: 'test-owner' }),
    ]);
    const { members } = await readAccess();
    expect(members.filter(({ role }) => role === 'OWNER')).toHaveLength(1);
  });

  test('someone who is not in the essay', async () => {
    const error = {
      code: 'NOT_FOUND',
      message: 'This person is not in this essay',
    };
    expect(await refusal(change('test-user', 'EDITOR'))).toEqual(error);
    expect(
      await refusal(owner.remove.mutate({ pageId, userId: 'test-user' }))
    ).toEqual(error);
  });
});

describe('an invite', () => {
  const EMAIL = 'new.friend@example.com';
  const message = {
    other:
      'This invite is for another email. Sign in with the email it was made for',
    closed:
      'This invite was already used, revoked or has expired. Ask for a new one',
  };
  const invite = async (
    role: 'EDITOR' | 'VIEWER' = 'EDITOR',
    email = 'New.Friend@Example.com'
  ) =>
    (await as('owner').essayPeople.invite.mutate({ pageId, email, role }))
      .token;
  /** The person `user`, who has this email in Clerk */
  const signIn = (address: string, isVerified = true) => {
    fakeClerk.addUser({
      id: getClerkId('user'),
      emails: [{ address, isVerified }],
    });
  };
  const accept = (token: string) =>
    as('user').essayPeople.acceptInvite.mutate(token);
  const expectRefused = async (token: string, code: string, text: string) => {
    const before = await readEverything();
    expect(await refusal(accept(token))).toEqual({ code, message: text });
    expect(await readEverything()).toEqual(before);
  };

  test('lets the invited person in, once', async () => {
    const token = await invite();
    signIn(EMAIL);
    expect(await accept(token)).toEqual({ pageId });
    await as('user').page.saveEssayDraft.mutate({
      pageId,
      revision: 1,
      document: createDocument('By the friend'),
    });
    expect(
      await refusal(
        as('user').page.publishEssay.mutate({ pageId, revision: 2 })
      )
    ).toMatchObject({ message: REFUSALS.manage });

    await expectRefused(token, 'BAD_REQUEST', message.closed);
    // Also not after the person was removed
    await as('owner').essayPeople.remove.mutate({
      pageId,
      userId: 'test-user',
    });
    await expectRefused(token, 'BAD_REQUEST', message.closed);
  });

  test('works for two clicks at the same moment only once', async () => {
    const token = await invite();
    signIn(EMAIL);
    const results = await Promise.allSettled([accept(token), accept(token)]);
    expect(results.map(({ status }) => status).sort()).toEqual([
      'fulfilled',
      'rejected',
    ]);
  });

  test('is only for the invited email', async () => {
    const token = await invite();
    signIn('someone.else@example.com');
    await expectRefused(token, 'FORBIDDEN', message.other);
  });

  test('needs an email that was verified', async () => {
    const token = await invite();
    signIn(EMAIL, false);
    await expectRefused(token, 'FORBIDDEN', message.other);
  });

  test('ends after 14 days', async () => {
    const token = await invite();
    signIn(EMAIL);
    const stored = (await readAccess()).invites.find((x) => x.email === EMAIL)!;
    const days =
      (stored.expiresAt.getTime() - stored.createdAt.getTime()) / 86_400_000;
    expect(days).toBe(14);
    await prisma.essayInvite.update({
      where: { id: stored.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await expectRefused(token, 'BAD_REQUEST', message.closed);
  });

  test('ends when it is revoked, or when a new one is made', async () => {
    const first = await invite();
    const second = await invite('VIEWER');
    signIn(EMAIL);
    await expectRefused(first, 'BAD_REQUEST', message.closed);

    const { invites } = await as('owner').essayPeople.list.query(pageId);
    const open = invites.filter(({ email }) => email === EMAIL);
    expect(open).toMatchObject([{ role: 'VIEWER' }]);
    const revoke = () =>
      as('owner').essayPeople.revokeInvite.mutate({
        pageId,
        inviteId: open[0]!.id,
      });
    await revoke();
    await expectRefused(second, 'BAD_REQUEST', message.closed);
    expect(await refusal(revoke())).toMatchObject({ code: 'NOT_FOUND' });
  });

  test('needs an account and the right link', async () => {
    const token = await invite();
    const before = await readEverything();
    expect(
      await refusal(as('signed out').essayPeople.acceptInvite.mutate(token))
    ).toEqual({ code: 'UNAUTHORIZED', message: 'UNAUTHORIZED' });
    expect(await readEverything()).toEqual(before);
    signIn(EMAIL);
    await expectRefused(`${token}x`, 'NOT_FOUND', 'This invite does not exist');
  });

  test('raises a role, but never lowers it', async () => {
    signIn(EMAIL);
    const readRole = async () =>
      (await readAccess()).members.find((x) => x.userId === 'test-user')?.role;
    await accept(await invite('VIEWER'));
    expect(await readRole()).toBe('VIEWER');
    await accept(await invite('EDITOR'));
    expect(await readRole()).toBe('EDITOR');
    await accept(await invite('VIEWER'));
    expect(await readRole()).toBe('EDITOR');
  });

  test('to an essay that was deleted does not work', async () => {
    const token = await invite();
    signIn(EMAIL);
    await as('owner').page.deletePage.mutate(pageId);
    await expectRefused(
      token,
      'NOT_FOUND',
      'This essay does not exist or was deleted'
    );
  });

  test('is stored and logged without its token', async () => {
    const token = await invite();
    const log = await prisma.logging.findMany();
    const stored = JSON.stringify([await readAccess(), log]);
    expect(stored).not.toContain(token);
    expect(JSON.stringify(log).toLowerCase()).not.toContain(EMAIL);
  });

  test('cannot be made for an owner, or without a real email', async () => {
    const before = await readEverything();
    for (const wrong of [{ role: 'OWNER' }, { email: 'nobody' }]) {
      const input = { pageId, email: EMAIL, role: 'EDITOR', ...wrong };
      expect(
        await refusal(
          as('owner').essayPeople.invite.mutate(
            // The types already refuse it
            input as { pageId: string; email: string; role: 'EDITOR' }
          )
        )
      ).toMatchObject({ code: 'BAD_REQUEST' });
    }
    expect(await readEverything()).toEqual(before);
  });
});
