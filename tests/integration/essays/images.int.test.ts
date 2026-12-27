import { beforeEach, describe, expect, test, vi } from 'vitest';
import { POST } from '~/app/api/upload/route';
import { MAX_IMAGE_SIZE } from '~/utils/image-file';
import { seedEssay } from '../fixtures/essays';
import { getClerkId, seedEssayPeople } from '../fixtures/users';
import { as, refusal, type Visitor } from '../support/client';
import { requestClerkId } from '../support/fake-clerk';

const blob = vi.hoisted(() => ({
  put: vi.fn((path: string, _file: File, _options: object) =>
    Promise.resolve({ url: `https://images.example/${path}` })
  ),
  list: vi.fn(() =>
    Promise.resolve({ blobs: [{ url: 'https://images.example/a.png' }] })
  ),
}));
vi.mock('@vercel/blob', () => blob);

const PNG = '\x89PNG\r\n\x1a\n';

const upload = (visitor: Visitor, content = PNG, name = 'image.png') => {
  const body = new FormData();
  body.append(
    'file',
    new File([Uint8Array.from(content, (x) => x.charCodeAt(0))], name, {
      type: 'image/png',
    })
  );
  const request = new Request('http://localhost/api/upload', {
    method: 'POST',
    body,
  });
  return requestClerkId.run(
    visitor === 'signed out' ? null : getClerkId(visitor),
    () => POST(request)
  );
};

beforeEach(async () => {
  blob.put.mockClear();
  blob.list.mockClear();
  await seedEssayPeople((await seedEssay({ ownerIds: [] })).id);
});

test.each(['editor', 'owner', 'admin'] as const)(
  '%s can upload and see the images',
  async (visitor) => {
    const response = await upload(visitor);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      url: 'https://images.example/restoration/image.png',
    });
    expect(await as(visitor).image.getImages.query()).toEqual([
      'https://images.example/a.png',
    ]);
  }
);

test.each(['signed out', 'user', 'viewer', 'outsider'] as const)(
  '%s is refused',
  async (visitor) => {
    const isSignedOut = visitor === 'signed out';
    expect((await upload(visitor)).status).toBe(isSignedOut ? 401 : 403);
    expect(await refusal(as(visitor).image.getImages.query())).toEqual(
      isSignedOut
        ? { code: 'UNAUTHORIZED', message: 'UNAUTHORIZED' }
        : {
            code: 'FORBIDDEN',
            message: 'Only people who can edit an essay can see the images',
          }
    );
    expect(blob.put).not.toHaveBeenCalled();
    expect(blob.list).not.toHaveBeenCalled();
  }
);

describe('the file', () => {
  test.each([
    ['png', 'image/png', PNG],
    ['jpg', 'image/jpeg', '\xff\xd8\xff\xe0'],
    ['gif', 'image/gif', 'GIF89a'],
    ['webp', 'image/webp', 'RIFF\0\0\0\0WEBPVP8 '],
  ])('is stored as %s, whatever its name says', async (ext, type, content) => {
    expect((await upload('editor', content, 'a/b.html')).status).toBe(200);
    expect(blob.put.mock.calls[0]?.[0]).toMatch(
      new RegExp(`^restoration/[^/]+\\.${ext}$`)
    );
    expect(blob.put.mock.calls[0]?.[2]).toMatchObject({ contentType: type });
  });

  test.each([
    ['a web page', '<!DOCTYPE html><script>'],
    ['an SVG', '<svg xmlns="http://www.w3.org/2000/svg">'],
    ['empty', ''],
  ])('is refused when it is %s', async (_, content) => {
    expect((await upload('editor', content)).status).toBe(415);
    expect(blob.put).not.toHaveBeenCalled();
  });

  test('is refused when it is too large', async () => {
    const pad = (size: number) => PNG.padEnd(size, ' ');
    expect((await upload('editor', pad(MAX_IMAGE_SIZE + 1))).status).toBe(413);
    expect(blob.put).not.toHaveBeenCalled();
    expect((await upload('editor', pad(MAX_IMAGE_SIZE))).status).toBe(200);
  });
});
