import { prisma } from '~/server/db';
import { type Actor } from '~/server/services/actor';
import { editEssayDraft } from '~/server/services/essay-edits';
import { readEssays } from './essays';
import { readTimeline } from './events';

/** Without a request, for tests that need an edit by Claude */
export const claude: Actor = {
  userId: 'test-edit',
  name: 'Test edit',
  role: 'edit',
  via: 'MCP',
  clientName: 'Claude',
};

export const editAsClaude = (pageId: string, revision: number, text: string) =>
  editEssayDraft({
    db: prisma,
    actor: claude,
    pageId,
    revision,
    // The block of `createDocument`
    changes: [{ op: 'replace', id: 'a', block: { type: 'paragraph', text } }],
  });

/** Oldest first */
export const readChanges = () =>
  prisma.change.findMany({
    include: { entries: { orderBy: { seq: 'asc' } } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });

export const readLastChange = async () => {
  const change = (await readChanges()).pop();
  if (!change) throw new Error('Nothing was recorded');
  return change;
};

/** Everything stored, without the counters and times that every save changes */
export const readStoredValues = async () => {
  const { events, topics } = await readTimeline();
  return {
    events: events.map((event) => ({ ...event, version: null })),
    topics: topics.map((topic) => ({ ...topic, version: null })),
    essays: (await readEssays()).map(({ document, ...page }) => ({
      ...page,
      draft: document?.draft,
      published: document?.published,
    })),
  };
};
