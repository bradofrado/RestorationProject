import { type Prisma } from '@prisma/client';
import { type SuggestedFields } from '~/utils/types/suggestions';
import { type CopyOf, loadCopy, parseEntity } from '../change-copies';
import {
  describeEntity,
  describeEvent,
  getNames,
  type Names,
} from '../change-rows';
import { type Evidence } from '../changes';
import { type Db } from '../db';
import { FIELDS, getSuggestedFields, toEventFields } from '../suggested-fields';
import { parseLinks } from './categoriesDAO';
import { findLikelyDuplicates, type LikelyDuplicate } from './eventDAO';

const OWN_PAGE_SIZE = 20;
/** Each one is compared with every event */
const REVIEW_PAGE_SIZE = 10;
const MAX_DUPLICATES = 10;

type EventCopy = CopyOf<'event'>;

/** Everything that this person sent for review, also what is approved by now */
export const isSentBy = (authorId: string): Prisma.ChangeWhereInput => ({
  authorId,
  // An approved suggestion is applied, and has a reviewer
  OR: [{ status: { not: 'APPLIED' } }, { reviewerId: { not: null } }],
});

/** Newest first, with the result and the note of the reviewer */
export const getOwnSuggestions = async ({
  db,
  authorId,
  cursor,
}: {
  db: Db;
  authorId: string;
  cursor?: string;
}) => {
  const changes = await db.change.findMany({
    where: isSentBy(authorId),
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: OWN_PAGE_SIZE + 1,
    ...(cursor && { cursor: { id: cursor }, skip: 1 }),
    include: {
      entries: { orderBy: { seq: 'asc' } },
      undoneBy: { select: { id: true } },
    },
  });
  const names = await getNames(db, null);
  const shown = changes.slice(0, OWN_PAGE_SIZE);
  return {
    suggestions: shown.map((change) => ({
      id: change.id,
      status: change.status,
      summary: change.summary,
      reason: change.reason,
      reviewNote: change.reviewNote,
      createdAt: change.createdAt,
      isUndone: change.undoneBy !== null,
      wasEdited: change.entries.some(({ submitted }) => submitted !== null),
      entries: change.entries.map((entry) => ({
        id: entry.id,
        rows: describeEntity(parseEntity(entry), names),
      })),
    })),
    nextCursor:
      changes.length > OWN_PAGE_SIZE ? shown[shown.length - 1]?.id : undefined,
  };
};

export const countPendingSuggestions = (db: Db) =>
  db.change.count({ where: { status: 'PENDING' } });

const getSite = (link: string) => {
  try {
    return new URL(link).hostname.replace(/^www\./, '');
  } catch {
    return link;
  }
};

/** The websites that the events already link to */
const getKnownSites = async (db: Db) => {
  const events = await db.timelineItem.findMany({
    where: { isDeleted: false },
    select: { links: true },
  });
  return new Set(
    events.flatMap(({ links }) =>
      parseLinks(links).map(({ link }) => getSite(link))
    )
  );
};

/** One value of a suggestion, with what it was and what it is now */
interface ReviewRow {
  field: keyof typeof FIELDS | null;
  label: string;
  before: string | null;
  now: string | null;
  after: string | null;
  /** Changed since the suggestion was sent, so the admin has to choose */
  isConflict: boolean;
}

const getRows = (
  before: EventCopy | null,
  after: EventCopy,
  current: EventCopy | null,
  names: Names
): ReviewRow[] => {
  const read = (copy: EventCopy | null) => {
    const values = copy && describeEvent(copy, names);
    return (label: string) => values?.[label] || null;
  };
  const [old, now, suggested] = [before, current, after].map(read);
  if (!old || !now || !suggested) return [];

  // All of a new event, or all of what a deletion would hide
  if (!before || after.isDeleted) {
    return Object.values(FIELDS).flatMap(({ label }) => {
      const value = before ? now(label) ?? old(label) : suggested(label);
      if (value === null) return [];
      return {
        field: null,
        label,
        before: before && value,
        now: before && value,
        after: before ? null : value,
        isConflict: false,
      };
    });
  }
  return getSuggestedFields(before, after, current ?? before).map(
    ({ field, isConflict }) => {
      const { label } = FIELDS[field];
      return {
        field,
        label,
        before: old(label),
        now: now(label),
        after: suggested(label),
        isConflict,
      };
    }
  );
};

/** What the event would be, for the form where the admin can change it */
const getResult = (
  before: EventCopy | null,
  after: EventCopy,
  current: EventCopy | null
): SuggestedFields => {
  const suggested = toEventFields(after);
  const { text, date, endDate, subcategory, topicIds, links } =
    before && current
      ? {
          ...toEventFields(current),
          ...Object.fromEntries(
            getSuggestedFields(before, after, current).map(({ field }) => [
              field,
              suggested[field],
            ])
          ),
        }
      : suggested;
  return { text, date, endDate, subcategory, topicIds, links };
};

/** Oldest first, with everything that an admin needs to decide */
export const getPendingSuggestions = async ({
  db,
  cursor,
}: {
  db: Db;
  cursor?: string;
}) => {
  const changes = await db.change.findMany({
    where: { status: 'PENDING' },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: REVIEW_PAGE_SIZE + 1,
    ...(cursor && { cursor: { id: cursor }, skip: 1 }),
    include: { entries: { orderBy: { seq: 'asc' } } },
  });
  const shown = changes.slice(0, REVIEW_PAGE_SIZE);
  const names = await getNames(db, null);
  const knownSites = await getKnownSites(db);

  const entries = shown.flatMap(({ id: changeId, entries }) =>
    entries.flatMap((entry) => {
      const entity = parseEntity(entry);
      return entity.type === 'event' ? [{ changeId, entry, entity }] : [];
    })
  );
  const versions = new Map(
    (
      await db.timelineItem.findMany({
        where: {
          id: { in: entries.flatMap((x) => Number(x.entry.entityId) || []) },
        },
        select: { id: true, version: true },
      })
    ).map(({ id, version }) => [id, version])
  );
  const added = entries.filter(({ entity }) => !entity.before);
  const similar = added.length
    ? await findLikelyDuplicates(
        db,
        added.map(({ entity }) => {
          const event = toEventFields(entity.after);
          return { ...event, links: event.links.map(({ link }) => link) };
        })
      )
    : [];
  const duplicates = new Map(
    added.map(({ entry }, i) => [entry.id, similar[i] ?? []])
  );

  const describe = async ({
    changeId,
    entry,
    entity: { before, after },
  }: (typeof entries)[number]) => {
    const eventId = entry.entityId === null ? null : Number(entry.entityId);
    const current = eventId ? await loadCopy(db, 'event', `${eventId}`) : null;
    const { quotes = [], notDuplicatesOf = [] } =
      (entry.evidence as unknown as Evidence | null) ?? {};
    const isDeletion = entry.op === 'delete';
    const result = getResult(before, after, current);
    const oldLinks = before ? parseLinks(before.links) : [];
    const siblings = entries.filter((x) => x.changeId === changeId);
    return {
      id: entry.id,
      eventId,
      version: eventId === null ? null : versions.get(eventId) ?? null,
      kind: !before
        ? ('create' as const)
        : isDeletion
        ? ('delete' as const)
        : ('update' as const),
      title: (current ?? before ?? after).text,
      /** Someone else deleted the event, so nothing can be applied to it */
      isGone: eventId !== null && (!current || current.isDeleted),
      rows: getRows(before, after, current, names),
      result,
      links: (isDeletion ? [] : parseLinks(after.links)).map(
        ({ link, note }) => ({
          link,
          note,
          quotes: quotes.filter((x) => x.link === link).map((x) => x.quote),
          isNew: !oldLinks.some((x) => x.link === link),
          isNewSite: !knownSites.has(getSite(link)),
        })
      ),
      duplicates: (duplicates.get(entry.id) ?? [])
        .filter((x) => !siblings.some(({ entry }) => entry.id === x.id))
        .slice(0, MAX_DUPLICATES)
        .map(({ id, isSuggestion, date, text, because }: LikelyDuplicate) => ({
          id,
          isSuggestion,
          date,
          text,
          because,
          /** The contributor compared them, and said so */
          isSaidDifferent: notDuplicatesOf.includes(id),
        })),
    };
  };

  const described = await Promise.all(entries.map(describe));
  return {
    suggestions: shown.map((change) => ({
      id: change.id,
      summary: change.summary,
      reason: change.reason,
      authorName: change.authorName,
      via: change.via,
      clientName: change.clientName,
      createdAt: change.createdAt,
      events: described.filter((_, i) => entries[i]?.changeId === change.id),
    })),
    nextCursor:
      changes.length > REVIEW_PAGE_SIZE
        ? shown[shown.length - 1]?.id
        : undefined,
  };
};
