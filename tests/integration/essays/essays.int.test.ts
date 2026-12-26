import { describe, expect, test } from 'vitest';
import { createDocument, readEssays, seedEssay } from '../fixtures/essays';
import { as, refusal } from '../support/client';
import { EDITORS, NOT_EDITORS } from '../support/refused';
import { revalidated } from '../support/revalidated';

const details = { title: 'New', description: 'About it', url: 'new' };
const essayPages = ['/', '/essays', '/timeline'];

describe.each(EDITORS)('the role %s', (role) => {
  const { page: api } = as(role);

  test('creates an essay that readers cannot see', async () => {
    const { id } = await api.createEssay.mutate(details);
    expect(await readEssays()).toMatchObject([
      {
        ...details,
        id,
        isPublished: false,
        document: { draft: [], published: null, revision: 0 },
      },
    ]);
  });

  test('changes the details, which revalidates both addresses', async () => {
    const { id } = await seedEssay();
    await api.updateEssayDetails.mutate({ pageId: id, details });
    expect(await readEssays()).toMatchObject([{ id, ...details }]);
    expect(revalidated).toEqual(
      new Set([...essayPages, '/essays/seer-stones', '/essays/new'])
    );
  });

  test('saves, publishes and unpublishes a draft', async () => {
    const { id: pageId } = await seedEssay();
    const document = createDocument('Changed');
    expect(
      await api.saveEssayDraft.mutate({ pageId, revision: 0, document })
    ).toEqual({ revision: 1, isChanged: true });
    expect(revalidated.size).toBe(0);

    await api.publishEssay.mutate({ pageId, revision: 1 });
    expect(await readEssays()).toMatchObject([
      { isPublished: true, document: { published: document, revision: 1 } },
    ]);
    const pages = new Set([...essayPages, '/essays/seer-stones']);
    expect(revalidated).toEqual(pages);

    revalidated.clear();
    await api.unpublishEssay.mutate(pageId);
    expect(await readEssays()).toMatchObject([{ isPublished: false }]);
    expect(revalidated).toEqual(pages);
  });

  test('deletes an essay, which keeps its row', async () => {
    const { id } = await seedEssay();
    await api.deletePage.mutate(id);
    expect(await readEssays()).toMatchObject([{ id, isDeleted: true }]);
    expect(revalidated).toContain('/essays/seer-stones');
  });
});

describe('an editor is refused', () => {
  const { page: api } = as('edit');

  test('an address that another essay uses', async () => {
    await seedEssay({ url: 'new' });
    const { id: pageId } = await seedEssay();
    const before = await readEssays();
    const error = {
      code: 'BAD_REQUEST',
      message: 'Another essay, maybe a deleted one, already has this address',
    };
    expect(await refusal(api.createEssay.mutate(details))).toEqual(error);
    expect(
      await refusal(api.updateEssayDetails.mutate({ pageId, details }))
    ).toEqual(error);
    expect(await readEssays()).toEqual(before);
    expect(revalidated.size).toBe(0);
  });

  test('saving or publishing over a newer draft', async () => {
    const { id: pageId } = await seedEssay();
    const save = (text: string) =>
      api.saveEssayDraft.mutate({
        pageId,
        revision: 0,
        document: createDocument(text),
      });
    await save('First');
    const before = await readEssays();
    const error = {
      code: 'CONFLICT',
      message: 'This essay was changed somewhere else',
    };
    expect(await refusal(save('Second'))).toEqual(error);
    expect(
      await refusal(api.publishEssay.mutate({ pageId, revision: 0 }))
    ).toEqual(error);
    expect(await readEssays()).toEqual(before);
  });

  test('an essay that does not exist', async () => {
    const pageId = 'none';
    for (const request of [
      () => api.updateEssayDetails.mutate({ pageId, details }),
      () => api.saveEssayDraft.mutate({ pageId, revision: 0, document: [] }),
      () => api.publishEssay.mutate({ pageId, revision: 0 }),
      () => api.unpublishEssay.mutate(pageId),
      () => api.deletePage.mutate(pageId),
    ]) {
      expect(await refusal(request())).toEqual({
        code: 'NOT_FOUND',
        message: 'This essay does not exist or was deleted',
      });
    }
    expect(await readEssays()).toEqual([]);
  });

  test('publishing a link that is not a web page', async () => {
    const { id: pageId } = await seedEssay({
      draft: createDocument('Text', 'javascript:alert(1)'),
    });
    const before = await readEssays();
    expect(
      await refusal(api.publishEssay.mutate({ pageId, revision: 0 }))
    ).toEqual({
      code: 'BAD_REQUEST',
      message:
        'The link "javascript:alert(1)" must start with https:// or http://',
    });
    expect(await readEssays()).toEqual(before);
  });
});

describe.each(NOT_EDITORS)('someone %s', (visitor) => {
  test('cannot read a draft or change an essay', async () => {
    const { id: pageId } = await seedEssay();
    const before = await readEssays();
    const { page: api } = as(visitor);

    expect(await refusal(api.getEssayDraft.query(pageId))).toEqual({
      code: 'UNAUTHORIZED',
      message: 'UNAUTHORIZED',
    });
    for (const request of [
      () => api.createEssay.mutate(details),
      () => api.updateEssayDetails.mutate({ pageId, details }),
      () => api.saveEssayDraft.mutate({ pageId, revision: 0, document: [] }),
      () => api.publishEssay.mutate({ pageId, revision: 0 }),
      () => api.unpublishEssay.mutate(pageId),
      () => api.deletePage.mutate(pageId),
    ]) {
      expect(await refusal(request())).toEqual({
        code: 'UNAUTHORIZED',
        message:
          visitor === 'user'
            ? 'Only editors and admins can do this'
            : 'UNAUTHORIZED',
      });
    }
    expect(await readEssays()).toEqual(before);
    expect(revalidated.size).toBe(0);
  });
});
