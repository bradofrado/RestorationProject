import { type Prisma } from '@prisma/client';
import { type Entity, getChangedFields } from './change-copies';

export type EntityWithId = Entity & { id: string };

const MAX_LABEL_LENGTH = 80;

const shorten = (text: string) => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > MAX_LABEL_LENGTH
    ? `${line.slice(0, MAX_LABEL_LENGTH - 1).trimEnd()}…`
    : line;
};

const joinWords = (words: string[]) =>
  words.length > 1
    ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1] ?? ''}`
    : words.join('');

const DETAIL_NAMES: Record<string, string> = { url: 'address' };

const NOUNS: Record<Entity['type'], string> = {
  event: 'event',
  topic: 'topic',
  essayDetails: 'essay',
  essayDraft: 'essay',
  essayPublished: 'essay',
};

/** What to call it: the text of an event, or the name of a topic or essay */
const getLabel = async (tx: Prisma.TransactionClient, entity: EntityWithId) => {
  switch (entity.type) {
    case 'event':
      return entity.after.text;
    case 'topic':
      return entity.after.name;
    case 'essayDetails':
      return entity.after.title;
    default: {
      const page = await tx.page.findUnique({
        where: { id: entity.id },
        select: { title: true },
      });
      return page?.title ?? '';
    }
  }
};

export const getOperation = ({ before, after }: Entity) => {
  if (!before) return 'create';
  return 'isDeleted' in after && 'isDeleted' in before && after.isDeleted
    ? before.isDeleted
      ? 'update'
      : 'delete'
    : 'update';
};

/** The words before "the event" */
const getVerb = (entity: Entity) => {
  const { before, after } = entity;
  switch (entity.type) {
    case 'essayDraft':
      return 'edited the draft of';
    case 'essayPublished':
      return entity.after.isPublished ? 'published' : 'unpublished';
  }
  switch (getOperation(entity)) {
    case 'create':
      return 'added';
    case 'delete':
      return 'deleted';
  }
  const fields = getChangedFields(before, after);
  if (fields.includes('isDeleted')) return 'brought back';
  return entity.type === 'essayDetails'
    ? `changed the ${joinWords(
        fields.map((field) => DETAIL_NAMES[field] ?? field)
      )} of`
    : 'changed';
};

/** What was done, to read after a name, such as "added 12 events" */
export const summarizeEntities = async (
  tx: Prisma.TransactionClient,
  entities: EntityWithId[]
) => {
  const [first] = entities;
  if (!first) return '';
  if (entities.length === 1) {
    const label = shorten(await getLabel(tx, first));
    return `${getVerb(first)} the ${NOUNS[first.type]} “${label}”`;
  }
  const verbs = new Set(entities.map(getVerb));
  const nouns = new Set(entities.map(({ type }) => NOUNS[type]));
  const verb = verbs.size === 1 ? getVerb(first) : 'changed';
  const noun = nouns.size === 1 ? `${NOUNS[first.type]}s` : 'things';
  return `${verb} ${entities.length} ${noun}`;
};
