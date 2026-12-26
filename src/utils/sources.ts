import { decode } from 'entities';
import sourceTitles from './source-titles.json';
import { type PublicEvent } from './events';
import { type Annotation } from './types/annotation';

export const UNTITLED = 'Untitled item';
export const OTHER_ARCHIVES = 'Other archives';
const MAX_NOTE_TITLE_LENGTH = 90;
const LARGEST_ARCHIVES = 5;

export interface Source {
  title: string;
  archive: string;
  /** Left out when the title already says the same thing */
  note?: string;
  link: string;
}

const titles = sourceTitles as Record<
  string,
  { title: string | null; archive: string } | undefined
>;

const getHost = (link: string) => {
  try {
    return new URL(link).hostname.replace(/^www\./, '');
  } catch {
    return undefined;
  }
};

const archivesByHost = new Map(
  Object.entries(titles).map(([link, source]) => [
    getHost(link),
    source?.archive,
  ])
);

const getArchive = (link: string) => {
  const host = getHost(link);
  return archivesByHost.get(host) ?? host ?? link;
};

const simplify = (text: string) =>
  text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

const saysTheSame = (note: string, title: string) => {
  const simpleNote = simplify(note);
  // Titles of revelations end with a section, "(D&C 57)", that notes leave out
  return (
    simpleNote === simplify(title) ||
    simpleNote === simplify(title.replace(/\([^)]*\)$/, ''))
  );
};

/** Gives a stored link a readable title and the name of its archive */
export const getSource = (annotation: Annotation): Source => {
  const known = titles[annotation.link];
  // Links typed inside an essay's text are saved with "&amp;" for "&"
  const link = known ? annotation.link : decode(annotation.link);
  const { title, archive } = known ?? titles[link] ?? {};
  const note = annotation.note ? decode(annotation.note).trim() : '';
  const source = { archive: archive ?? getArchive(link), link };

  if (title) {
    return {
      ...source,
      title,
      note: note && !saysTheSame(note, title) ? note : undefined,
    };
  }

  if (note && note.length <= MAX_NOTE_TITLE_LENGTH) {
    return { ...source, title: note };
  }

  return { ...source, title: UNTITLED, note: note || undefined };
};

export interface Count {
  name: string;
  count: number;
}

/** Counts by archive: the five largest, then everything else together */
export const countArchives = (archives: string[]): Count[] => {
  const counts = new Map<string, number>();
  archives.forEach((name) => counts.set(name, (counts.get(name) ?? 0) + 1));

  const sorted = Array.from(counts, ([name, count]) => ({ name, count })).sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name, 'en')
  );
  const other = sorted
    .slice(LARGEST_ARCHIVES)
    .reduce((total, { count }) => total + count, 0);

  return sorted
    .slice(0, LARGEST_ARCHIVES)
    .concat(other ? { name: OTHER_ARCHIVES, count: other } : []);
};

export interface SourceDocument {
  key: string;
  title: string;
  archive: string;
  /** What the archive is filtered by, which is shared by the smaller ones */
  group: string;
  events: { id: number; links: string[] }[];
}

/**
 * Groups the links on events by document, so that different pages of one
 * document make one entry. The most cited document is first.
 */
export const groupSources = (
  events: PublicEvent[]
): { documents: SourceDocument[]; archives: Count[] } => {
  const documents = new Map<string, SourceDocument>();

  for (const event of events) {
    for (const { title, archive, link } of event.sources) {
      const isUntitled = title === UNTITLED;
      const key = JSON.stringify(isUntitled ? [link] : [title, archive]);
      const document = documents.get(key) ?? {
        key,
        title: isUntitled
          ? `${UNTITLED} cited for ${event.date.replace(/^About/, 'about')}`
          : title,
        archive,
        group: archive,
        events: [],
      };
      documents.set(key, document);

      const cited = document.events.find((x) => x.id === event.id);
      if (!cited) {
        document.events.push({ id: event.id, links: [link] });
      } else if (!cited.links.includes(link)) {
        cited.links.push(link);
      }
    }
  }

  const sorted = Array.from(documents.values()).sort(
    (a, b) =>
      b.events.length - a.events.length || a.title.localeCompare(b.title, 'en')
  );
  const archives = countArchives(sorted.map(({ archive }) => archive));
  const names = new Set(archives.map(({ name }) => name));

  return {
    archives,
    documents: sorted.map((document) => ({
      ...document,
      group: names.has(document.archive) ? document.archive : OTHER_ARCHIVES,
    })),
  };
};
