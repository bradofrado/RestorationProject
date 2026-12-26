/** @jest-environment node */
import { type Session } from 'next-auth';
import { POST } from '~/app/api/upload/route';
import { pageRouter } from '~/server/api/routers/page';
import { getServerAuthSession } from '~/server/auth';
import { uploadImage } from '~/server/dao/image';
import { type UserRole } from '~/utils/types/auth';

jest.mock('src/server/auth', () => ({ getServerAuthSession: jest.fn() }));
jest.mock('src/server/db', () => ({ prisma: {} }));
jest.mock('src/server/dao/image', () => ({
  uploadImage: jest.fn(() => Promise.resolve({ url: '/image.png' })),
}));
jest.mock('src/env.mjs', () => ({ env: { NODE_ENV: 'test' } }));
// superjson only ships as an ES module, which Jest does not transform
jest.mock('superjson', () => ({
  serialize: (x: unknown) => x,
  deserialize: (x: unknown) => x,
}));

const createSession = (role: UserRole): Session => ({
  user: { id: '1', name: 'Name', email: 'a@example.com', role },
  expires: '',
});

const pages = [
  { url: 'live', isPublished: true, isDeleted: false, settings: [] },
  { url: 'hidden', isPublished: false, isDeleted: false, settings: [] },
  { url: 'deleted', isPublished: true, isDeleted: true, settings: [] },
];
type Where = Partial<(typeof pages)[number]>;
const find = ({ where = {} }: { where?: Where }) =>
  pages.filter((page) =>
    (Object.keys(where) as (keyof Where)[]).every(
      // Prisma ignores filters that are undefined
      (key) => where[key] === undefined || where[key] === page[key]
    )
  );

const createCaller = (session: Session | null) =>
  pageRouter.createCaller({
    session,
    logger: { info: () => Promise.resolve() },
    prisma: {
      page: {
        findMany: (args: { where?: Where }) => Promise.resolve(find(args)),
        findFirst: (args: { where?: Where }) =>
          Promise.resolve(find(args)[0] ?? null),
      },
    },
  } as unknown as Parameters<typeof pageRouter.createCaller>[0]);

describe.each([
  ['signed out', null],
  ['signed in without the edit role', createSession('user')],
])('someone %s', (_, session) => {
  const caller = createCaller(session);

  it('only gets published essays', async () => {
    expect((await caller.getPages()).map(({ url }) => url)).toEqual(['live']);
    expect(await caller.getPageNames()).toEqual(['live']);
    expect(await caller.getPage('live')).toMatchObject({ url: 'live' });
    await expect(caller.getPage('hidden')).rejects.toThrow('Invalid input');
  });

  it('cannot read or save a draft', async () => {
    const error = { code: 'UNAUTHORIZED' };
    await expect(caller.getEssayDraft('1')).rejects.toMatchObject(error);
    await expect(
      caller.saveEssayDraft({ pageId: '1', revision: 0, document: [] })
    ).rejects.toMatchObject(error);
  });

  it('cannot publish, create or change an essay', async () => {
    const details = { title: 'Title', description: '', url: 'url' };
    const calls = [
      caller.publishEssay({ pageId: '1', revision: 0 }),
      caller.unpublishEssay('1'),
      caller.createEssay(details),
      caller.updateEssayDetails({ pageId: '1', details }),
    ];
    for (const call of await Promise.allSettled(calls)) {
      expect(call).toMatchObject({ reason: { code: 'UNAUTHORIZED' } });
    }
  });

  it('cannot upload', async () => {
    jest.mocked(getServerAuthSession).mockResolvedValue(session);
    const response = await POST(createUpload());
    expect(response.status).toBe(401);
    expect(uploadImage).not.toHaveBeenCalled();
  });
});

describe.each(['edit', 'admin'] as const)('the role %s', (role) => {
  const caller = createCaller(createSession(role));

  it('also gets essays that are not published', async () => {
    const urls = (await caller.getPages()).map(({ url }) => url);
    expect(urls).toEqual(['live', 'hidden']);
    expect(await caller.getPage('hidden')).toMatchObject({ url: 'hidden' });
    await expect(caller.getPage('deleted')).rejects.toThrow('Invalid input');
  });

  it('can upload', async () => {
    jest.mocked(getServerAuthSession).mockResolvedValue(createSession(role));
    expect((await POST(createUpload())).status).toBe(200);
  });
});

function createUpload() {
  const body = new FormData();
  body.append('file', new File(['x'], 'image.png'));
  return new Request('http://localhost/api/upload', { method: 'POST', body });
}
