/** @jest-environment node */
import { Prisma } from '@prisma/client';
import { findEssay, getEssayDraft } from '~/server/dao/essayDAO';
import { type Db } from '~/server/db';
import { type Actor } from '~/server/services/actor';
import {
  createEssay,
  publishEssay,
  saveEssayDraft,
  updateEssayDetails,
} from '~/server/services/essays';
import { type EssayDocumentBlock } from '~/utils/essay-document/schema';

jest.mock('src/env.mjs', () => ({ env: { NODE_ENV: 'test' } }));

const actor: Actor = {
  userId: '1',
  name: 'Name',
  role: 'edit',
  via: 'WEBSITE',
};

const createDocument = (text: string): EssayDocumentBlock[] => [
  {
    id: 'a',
    type: 'paragraph',
    props: {},
    content: [{ type: 'text', text, styles: { bold: undefined } }],
    children: [],
  },
];
const stored = (text: string): unknown =>
  JSON.parse(JSON.stringify(createDocument(text)));

/** The integration tests check each role */
const essayMember = {
  findUnique: () => Promise.resolve({ role: 'OWNER' }),
};

/** What recordChange needs. The integration tests check what it records. */
const changeLog = {
  essayMember,
  $queryRaw: () => Promise.resolve([]),
  change: { create: () => Promise.resolve({ id: 'change' }) },
};

const createDb = () => {
  const row = {
    draft: stored('Old'),
    published: stored('Old'),
    revision: 3,
    page: { id: '1', title: 'Title', isPublished: false },
  };
  const db = {
    $transaction: (run: (tx: unknown) => unknown) => run(db),
    ...changeLog,
    page: {
      findUnique: () =>
        Promise.resolve({
          ...row.page,
          document: { published: row.published },
        }),
      update: ({ data }: { data: object }) => {
        Object.assign(row.page, data);
        return Promise.resolve({ url: 'essay' });
      },
    },
    essayDocument: {
      findFirst: ({ where }: { where: { pageId: string } }) =>
        Promise.resolve(where.pageId === '1' ? { ...row } : null),
      updateMany: (args: {
        where: { pageId: string; revision: number };
        data: { draft?: unknown; published?: unknown };
      }) => {
        const { pageId, revision } = args.where;
        if (pageId !== '1' || revision !== row.revision) {
          return Promise.resolve({ count: 0 });
        }
        if (args.data.published) {
          row.published = args.data.published;
          return Promise.resolve({ count: 1 });
        }
        row.draft = JSON.parse(JSON.stringify(args.data.draft));
        row.revision++;
        return Promise.resolve({ count: 1 });
      },
    },
  };
  return { db: db as unknown as Db, row };
};

describe('saveEssayDraft', () => {
  it('saves the draft without changing what is published', async () => {
    const { db, row } = createDb();
    const document = createDocument('New');
    expect(
      await saveEssayDraft({ actor, db, pageId: '1', revision: 3, document })
    ).toEqual({ revision: 4, isChanged: true });
    expect(row).toMatchObject({
      draft: stored('New'),
      published: stored('Old'),
    });
  });

  it('refuses to overwrite a newer draft', async () => {
    const { db, row } = createDb();
    const save = (text: string) =>
      saveEssayDraft({
        actor,
        db,
        pageId: '1',
        revision: 3,
        document: createDocument(text),
      });
    await save('First tab');
    await expect(save('Second tab')).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    expect(row.draft).toEqual(stored('First tab'));
    // The reply to the first save was lost, so it was sent again
    expect(await save('First tab')).toEqual({ revision: 4, isChanged: true });
  });

  it('does not create a document for an unknown essay', async () => {
    await expect(
      saveEssayDraft({
        actor,
        db: createDb().db,
        pageId: '2',
        revision: 0,
        document: [],
      })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('getEssayDraft', () => {
  it('tells whether the draft differs from what is published', async () => {
    const { db } = createDb();
    const get = () => getEssayDraft({ db, viewer: actor, pageId: '1' });
    expect(await get()).toMatchObject({ revision: 3, isChanged: false });
    const document = createDocument('New');
    await saveEssayDraft({ actor, db, pageId: '1', revision: 3, document });
    expect(await get()).toMatchObject({ revision: 4, isChanged: true });
    expect(await getEssayDraft({ db, viewer: actor, pageId: '2' })).toBeNull();
  });
});

describe('publishEssay', () => {
  it('shows the saved draft to readers', async () => {
    const { db, row } = createDb();
    const document = createDocument('New');
    await saveEssayDraft({ actor, db, pageId: '1', revision: 3, document });
    await publishEssay({ actor, db, pageId: '1', revision: 4 });
    expect(row).toMatchObject({
      published: stored('New'),
      revision: 4,
      page: { isPublished: true },
    });
  });

  it('refuses when a newer draft was saved', async () => {
    const { db, row } = createDb();
    await expect(
      publishEssay({ actor, db, pageId: '1', revision: 2 })
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(row.page.isPublished).toBe(false);
  });

  it('refuses a draft with a link that readers should not open', async () => {
    const { db, row } = createDb();
    const link = {
      type: 'footnote',
      props: { link: 'javascript:1', note: '' },
    };
    row.draft = [{ ...createDocument('')[0], content: [link] }];
    await expect(
      publishEssay({ actor, db, pageId: '1', revision: 3 })
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(row.published).toEqual(stored('Old'));
  });
});

describe('details of an essay', () => {
  const details = { title: 'Title', description: '', url: 'used' };
  const error = new Prisma.PrismaClientKnownRequestError('Unique', {
    code: 'P2002',
    clientVersion: '6',
  });
  const db = {
    ...changeLog,
    page: {
      findUnique: () =>
        Promise.resolve({ ...details, url: 'old', isDeleted: false }),
      findFirst: () => Promise.resolve({ url: 'old' }),
      create: () => Promise.reject(error),
      update: () => Promise.reject(error),
    },
  } as unknown as Db;

  it('explains that an address is already used', async () => {
    const message = expect.stringContaining(
      'already has this address'
    ) as string;
    await expect(createEssay({ actor, db, details })).rejects.toMatchObject({
      message,
    });
    await expect(
      updateEssayDetails({ actor, db, pageId: '1', details })
    ).rejects.toMatchObject({ message });
  });
});

describe('findEssay', () => {
  const createEssayDb = (page: object) =>
    ({
      essayMember,
      page: {
        findFirst: ({ where }: { where: { isPublished?: true } }) =>
          Promise.resolve(
            where.isPublished && !(page as { isPublished: boolean }).isPublished
              ? null
              : { title: 'Title', description: '', settings: [], ...page }
          ),
      },
    } as unknown as Db);
  const document = { draft: stored('Draft'), published: stored('Live') };
  const find = async (page: object, isEditor: boolean, isPreview: boolean) => {
    const db = createEssayDb(page);
    const viewer = isEditor ? actor : null;
    const essay = await findEssay({ db, url: 'essay', viewer, isPreview });
    return essay && (essay.blocks ? JSON.stringify(essay.blocks) : 'old');
  };

  it('never shows a draft to readers', async () => {
    const page = { isPublished: true, document };
    expect(await find(page, false, true)).toContain('Live');
    expect(await find({ ...page, isPublished: false }, false, true)).toBeNull();
  });

  it('shows editors a draft when they ask, or when nothing is live', async () => {
    const page = { isPublished: true, document };
    expect(await find(page, true, false)).toContain('Live');
    expect(await find(page, true, true)).toContain('Draft');
    expect(await find({ ...page, isPublished: false }, true, false)).toContain(
      'Draft'
    );
  });

  it('falls back to the old blocks and warns', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation();
    expect(
      await find({ isPublished: true, document: null }, false, false)
    ).toBe('old');
    expect(
      await find(
        { isPublished: true, document: { ...document, published: null } },
        false,
        false
      )
    ).toBe('old');
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});
