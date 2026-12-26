import { isWebLink } from './schema';

export interface MarkdownFootnote {
  link: string;
  note: string;
}

/** Characters that no text uses, so that a marker survives markdown parsing */
const markerRegex = /\uE000(\d+)\uE001/;
const createMarker = (index: number) => `\uE000${index}\uE001`;

const definitionRegex =
  /^ {0,3}\[\^([^\]\s]+)\]:[ \t]*(.*(?:\n(?:[ \t]+\S.*|[ \t]*\n(?: {4}|\t).*\S.*))*)(?:\n|$)/gm;

/** Finds the first web link, and uses the words around it as the note */
const parseDefinition = (text: string): MarkdownFootnote | null => {
  const match =
    /\[([^\]]*)\]\(<?(https?:\/\/(?:[^\s()<>]|\([^\s()<>]*\))+)>?(?:\s+"[^"]*")?\)|<(https?:\/\/[^\s<>]+)>|(https?:\/\/[^\s<>]+)/i.exec(
      text
    );
  if (!match) return null;

  const [whole, title = '', titledLink, bracketedLink, bareLink = ''] = match;
  // Punctuation after a bare link ends the sentence. A closing parenthesis can
  // belong to the link, as in /wiki/Book_(object).
  let trimmed = bareLink.replace(/[.,;:!?'"]+$/, '');
  if (trimmed.endsWith(')') && !trimmed.includes('(')) {
    trimmed = trimmed.replace(/[).,;:!?'"]+$/, '');
  }
  const link = titledLink ?? bracketedLink ?? trimmed;
  if (!isWebLink(link)) return null;

  const rest = titledLink || bracketedLink ? '' : whole.slice(link.length);
  const note = [
    text.slice(0, match.index),
    title,
    rest + text.slice(match.index + whole.length),
  ]
    .join(' ')
    .replace(/(\*\*|\*)(\S(?:.*?\S)?)\1/g, '$2')
    // Parentheses that only had the link in them
    .replace(/\(\s*\)/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?)])/g, '$1')
    // What is left of "note: link" or "link - note"
    .replace(/^[\s.,;:–—-]+|[\s,;:–—-]+$/g, '');
  return { link, note: /[\p{L}\p{N}]/u.test(note) ? note : '' };
};

/**
 * Replaces markdown footnotes with markers, and removes their definitions.
 * Anything without a matching web link stays as it was. Gives null when there
 * is nothing to replace.
 */
export const extractFootnotes = (markdown: string) => {
  const text = markdown.replace(/\r\n?/g, '\n');
  const definitions = new Map<string, MarkdownFootnote>();
  for (const [, id = '', body = ''] of text.matchAll(definitionRegex)) {
    const footnote = parseDefinition(body);
    if (footnote && !definitions.has(id)) definitions.set(id, footnote);
  }

  const footnotes: MarkdownFootnote[] = [];
  const used = new Set<string>();
  const marked = text.replace(
    /\[\^([^\]\s]+)\](?!:)/g,
    (reference, id: string) => {
      const footnote = definitions.get(id);
      if (!footnote) return reference;
      used.add(id);
      footnotes.push(footnote);
      return createMarker(footnotes.length - 1);
    }
  );
  if (!footnotes.length) return null;

  return {
    markdown: marked.replace(definitionRegex, (definition, id: string) =>
      used.has(id) ? '' : definition
    ),
    footnotes,
  };
};

interface PastedInline {
  type: string;
  text?: string;
  content?: unknown;
}
interface PastedBlock {
  content?: unknown;
  children: PastedBlock[];
}

const replaceInText = (item: PastedInline, footnotes: MarkdownFootnote[]) =>
  (item.text ?? '').split(markerRegex).flatMap((part, i): PastedInline[] => {
    const props = i % 2 ? footnotes[Number(part)] : undefined;
    if (props) return [{ type: 'footnote', props } as PastedInline];
    return part ? [{ ...item, text: part }] : [];
  });

/** Turns the markers in parsed blocks into footnotes */
export const insertFootnotes = <T extends PastedBlock>(
  blocks: T[],
  footnotes: MarkdownFootnote[]
): T[] =>
  blocks.map((block) => ({
    ...block,
    children: insertFootnotes(block.children, footnotes),
    ...(Array.isArray(block.content) && {
      content: (block.content as PastedInline[]).flatMap((item) => {
        if (item.type === 'text') return replaceInText(item, footnotes);
        if (!Array.isArray(item.content)) return [item];
        // A link cannot contain a footnote, so it goes after the link
        const parts = (item.content as PastedInline[]).flatMap((x) =>
          replaceInText(x, footnotes)
        );
        return [
          { ...item, content: parts.filter(({ type }) => type === 'text') },
          ...parts.filter(({ type }) => type !== 'text'),
        ];
      }),
    }),
  }));
