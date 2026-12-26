/** @jest-environment node */
import { getEssayDraft, saveEssayDraft } from '~/server/dao/essayDAO';
import { type Db } from '~/server/db';
import { type EssayDocumentBlock } from '~/utils/essay-document/schema';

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

const createDb = () => {
  const row = {
    draft: stored('Old'),
    published: stored('Old'),
    revision: 3,
    page: { id: '1', title: 'Title' },
  };
  const db = {
    essayDocument: {
      findFirst: ({ where }: { where: { pageId: string } }) =>
        Promise.resolve(where.pageId === '1' ? { ...row } : null),
      updateMany: (args: {
        where: { pageId: string; revision: number };
        data: { draft: unknown };
      }) => {
        const { pageId, revision } = args.where;
        if (pageId !== '1' || revision !== row.revision) {
          return Promise.resolve({ count: 0 });
        }
        row.draft = JSON.parse(JSON.stringify(args.data.draft));
        row.revision++;
        return Promise.resolve({ count: 1 });
      },
    },
  } as unknown as Db;
  return { db, row };
};

describe('saveEssayDraft', () => {
  it('saves the draft without changing what is published', async () => {
    const { db, row } = createDb();
    const document = createDocument('New');
    expect(
      await saveEssayDraft({ db, pageId: '1', revision: 3, document })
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
    const get = () => getEssayDraft({ db, pageId: '1' });
    expect(await get()).toMatchObject({ revision: 3, isChanged: false });
    const document = createDocument('New');
    await saveEssayDraft({ db, pageId: '1', revision: 3, document });
    expect(await get()).toMatchObject({ revision: 4, isChanged: true });
    expect(await getEssayDraft({ db, pageId: '2' })).toBeNull();
  });
});
