import { prisma } from '~/server/db';
import { type Actor } from '~/server/services/actor';
import { saveEssayDraft } from '~/server/services/essays';
import { createDocument, readEssays } from './essays';
import { readTimeline } from './events';

/** Claude has no tools for essays yet, so only a service can act for it */
export const claude: Actor = {
  userId: 'test-edit',
  name: 'Test edit',
  role: 'edit',
  via: 'MCP',
  clientName: 'Claude',
};

export const editAsClaude = (pageId: string, revision: number, text: string) =>
  saveEssayDraft({
    db: prisma,
    actor: claude,
    pageId,
    revision,
    document: createDocument(text),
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
