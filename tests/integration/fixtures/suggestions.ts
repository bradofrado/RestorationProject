import { as } from '../support/client';
import { claudeFor } from '../support/mcp';

export const source = 'https://example.org/journal';

/** What the form on the website sends */
export const createSuggestion = (topicIds: number[], fields: object = {}) => ({
  date: '1829-05-15',
  endDate: null,
  text: 'Oliver Cowdery is baptized',
  subcategory: null,
  topicIds,
  links: [{ link: source, note: 'Page 4', quote: 'I was baptized' }],
  reason: 'It is missing',
  ...fields,
});

/** Suggestions through Claude, by someone with the role `user` */
export const suggestUpdate = async (
  events: { id: number; version: number; [field: string]: unknown }[]
) => {
  const { changeId } = await claudeFor('user').ask('update_events', {
    events,
    reason: 'More exact',
  });
  return changeId as string;
};
export const suggestDeletion = async (ids: number[]) => {
  const { changeId } = await claudeFor('user').ask('delete_events', {
    ids,
    reason: 'Not needed',
  });
  return changeId as string;
};

export const readPending = async () =>
  (await as('admin').suggestions.getPending.query({})).suggestions;

/** The first suggestion that waits, and a decision that changes nothing in it */
export const readFirstPending = async () => {
  const [suggestion] = await readPending();
  if (!suggestion) throw new Error('Nothing waits for review');
  return {
    suggestion,
    decisions: suggestion.events.map(({ id, version }) => ({
      entryId: id,
      version,
    })),
  };
};
