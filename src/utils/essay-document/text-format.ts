import {
  type EssayDocumentBlock,
  type Inline,
  parseImages,
  parseItemIds,
  parseLinks,
  type TextInline,
} from './schema';

/**
 * How Claude reads and writes the text of a block:
 *
 *   **bold**, *italic*, [words](https://example.com), and [^1] for the first of
 *   the footnotes, which are in a separate list.
 *
 * A backslash before \ * [ ] or ^ keeps that character as text. Brackets that are
 * not a link or a footnote, such as "O[liver]", need none. Going both ways gives
 * the same text again.
 */

/** Text that does not follow the format. The message is safe to show. */
export class FormatError extends Error {
  constructor(message: string, readonly path: (string | number)[] = []) {
    super(message);
    this.name = 'FormatError';
  }
}

export interface FormattedFootnote {
  link: string;
  note?: string;
}

export interface FormattedText {
  text: string;
  footnotes?: FormattedFootnote[];
}

interface Styles {
  bold: boolean;
  italic: boolean;
}

const readStyles = ({ styles }: TextInline): Styles => ({
  bold: !!styles.bold,
  italic: !!styles.italic,
});

const isSameStyle = (a: Styles, b: Styles) =>
  a.bold === b.bold && a.italic === b.italic;

const createText = (text: string, { bold, italic }: Styles): TextInline => ({
  type: 'text',
  text,
  styles: { ...(bold && { bold }), ...(italic && { italic }) },
});

/** Joins neighbors with the same style, and leaves out empty text */
export const joinText = <T extends Inline>(content: T[]): T[] => {
  const joined: Inline[] = [];
  for (const item of content) {
    if (item.type === 'link') {
      joined.push({ ...item, content: joinText(item.content) });
      continue;
    }
    if (item.type === 'footnote') {
      joined.push(item);
      continue;
    }
    if (!item.text) continue;
    const last = joined[joined.length - 1];
    if (
      last?.type === 'text' &&
      isSameStyle(readStyles(last), readStyles(item))
    ) {
      joined[joined.length - 1] = createText(
        last.text + item.text,
        readStyles(item)
      );
    } else {
      joined.push(createText(item.text, readStyles(item)));
    }
  }
  return joined as T[];
};

const escapeMarks = (text: string) => text.replace(/[\\*]/g, '\\$&');

const escapeText = (text: string) =>
  text.replace(
    // Whole pairs of brackets stay readable when they cannot be anything else
    /[\\*]|\[(?!\^)([^\[\]]*)\](?!\()|[\[\]]/g,
    (match, inside?: string) =>
      inside === undefined ? `\\${match}` : `[${escapeMarks(inside)}]`
  );

const hasPairedParentheses = (link: string) => {
  let depth = 0;
  for (const character of link) {
    if (character === '(') depth++;
    if (character === ')' && --depth < 0) return false;
  }
  return depth === 0;
};

const escapeLink = (link: string) =>
  link.includes('\\') || !hasPairedParentheses(link)
    ? link.replace(/[\\()]/g, '\\$&')
    : link;

const PLAIN: Styles = { bold: false, italic: false };

export const formatInline = (content: Inline[]): FormattedText => {
  const footnotes: FormattedFootnote[] = [];
  let text = '';
  let styles = PLAIN;

  /** Every mark turns its style on or off */
  const setStyles = (next: Styles) => {
    const count =
      (next.bold === styles.bold ? 0 : 2) +
      (next.italic === styles.italic ? 0 : 1);
    text += '*'.repeat(count);
    styles = next;
  };
  const addText = (item: TextInline) => {
    setStyles(readStyles(item));
    text += escapeText(item.text);
  };

  for (const item of joinText(content)) {
    switch (item.type) {
      case 'text':
        addText(item);
        break;
      case 'footnote': {
        const { link, note } = item.props;
        footnotes.push({ link, ...(note && { note }) });
        text += `[^${footnotes.length}]`;
        break;
      }
      case 'link': {
        const [first] = item.content;
        if (first) setStyles(readStyles(first));
        const outside = styles;
        text += '[';
        // Words such as "^1" would otherwise look like a footnote
        if (first?.text.startsWith('^')) text += '\\';
        item.content.forEach(addText);
        setStyles(outside);
        text += `](${escapeLink(item.href)})`;
      }
    }
  }
  setStyles(PLAIN);
  return { text, ...(footnotes.length && { footnotes }) };
};

/** The position of the bracket that closes the one at `start`, or -1 */
const findClosing = (text: string, start: number, [open, close]: string) => {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === '\\') i++;
    else if (text[i] === open) depth++;
    else if (text[i] === close && --depth === 0) return i;
  }
  return -1;
};

/** The words and address of a link that starts here, if one does */
const findLink = (text: string, start: number) => {
  const wordsEnd = findClosing(text, start, '[]');
  if (wordsEnd < 0 || text[wordsEnd + 1] !== '(') return null;
  const end = findClosing(text, wordsEnd + 1, '()');
  if (end < 0) return null;
  return {
    words: text.slice(start + 1, wordsEnd),
    href: text.slice(wordsEnd + 2, end).replace(/\\([\\()])/g, '$1'),
    end,
  };
};

export const parseInline = ({
  text,
  footnotes = [],
}: FormattedText): Inline[] => {
  const styles = { ...PLAIN };
  const used = new Set<number>();
  const refuse = (message: string) => new FormatError(message, ['text']);

  const parse = (text: string, isInLink: boolean): Inline[] => {
    const content: Inline[] = [];
    let plain = '';
    const finishText = () => {
      if (plain) content.push(createText(plain, styles));
      plain = '';
    };

    for (let i = 0; i < text.length; i++) {
      const character = text[i] ?? '';
      const next = text[i + 1] ?? '';
      if (character === '\\' && next && '\\*[]^'.includes(next)) {
        plain += next;
        i++;
        continue;
      }
      if (character === '*') {
        const count = /^\*+/.exec(text.slice(i))?.[0].length ?? 1;
        if (count > 3) {
          throw refuse('Write \\* for each asterisk that is part of the text');
        }
        finishText();
        if (count >= 2) styles.bold = !styles.bold;
        if (count !== 2) styles.italic = !styles.italic;
        i += count - 1;
        continue;
      }
      const reference = /^\[\^(\d+)\]/.exec(text.slice(i, i + 12));
      const link =
        character === '[' && !reference ? findLink(text, i) : undefined;
      if (isInLink && (reference ?? link)) {
        throw refuse(
          'A link cannot have a footnote or another link in its words'
        );
      }
      if (reference) {
        const number = Number(reference[1]);
        const footnote = footnotes[number - 1];
        if (!footnote) throw refuse(`There is no footnote ${number}`);
        if (used.has(number)) {
          throw refuse(
            `Footnote ${number} is used twice. List it twice to cite it twice`
          );
        }
        used.add(number);
        finishText();
        content.push({
          type: 'footnote',
          props: { link: footnote.link, note: footnote.note ?? '' },
        });
        i += reference[0].length - 1;
        continue;
      }
      if (link) {
        finishText();
        content.push({
          type: 'link',
          href: link.href,
          content: parse(link.words, true) as TextInline[],
        });
        i = link.end;
        continue;
      }
      plain += character;
    }
    finishText();
    return content;
  };

  const content = parse(text, false);
  if (styles.bold || styles.italic) {
    throw refuse(
      'Bold or italic is not closed. Write \\* for an asterisk that is part of the text'
    );
  }
  const unused = footnotes.findIndex((_, i) => !used.has(i + 1));
  if (unused >= 0) {
    throw new FormatError(`The text has no [^${unused + 1}] for this`, [
      'footnotes',
      unused,
    ]);
  }
  return joinText(content);
};

type EventIds = 'all' | number[];

/** A block with its settings as plain fields. Its id and place are not here. */
export type FormattedBlock =
  | ({ type: 'heading'; level: number } & FormattedText)
  | ({ type: 'paragraph' | 'bulletListItem' } & FormattedText)
  | ({ type: 'numberedListItem'; start?: number } & FormattedText)
  | ({
      type: 'sourceQuote';
      reference: string;
      links: { link: string; note?: string }[];
      isVerse: boolean;
    } & FormattedText)
  | { type: 'timeline'; topicId: number; eventIds: EventIds }
  | {
      type: 'topicList';
      topicId: number;
      eventIds: EventIds;
      isGrouped: boolean;
    }
  | { type: 'essayImage'; url: string; alt: string; height: number }
  | {
      type: 'carousel';
      images: { url: string; alt: string }[];
      height: number;
    }
  | { type: 'custom'; name: string };

const formatEventIds = (itemIds: string): EventIds =>
  parseItemIds(itemIds) ?? 'all';
const parseEventIds = (eventIds: EventIds) =>
  eventIds === 'all' ? '' : JSON.stringify(eventIds);

export const formatBlock = (block: EssayDocumentBlock): FormattedBlock => {
  switch (block.type) {
    case 'heading':
    case 'paragraph':
    case 'bulletListItem':
    case 'numberedListItem':
      return {
        type: block.type,
        ...block.props,
        ...formatInline(block.content),
      } as FormattedBlock;
    case 'sourceQuote':
      return {
        type: block.type,
        ...formatInline(block.content),
        ...block.props,
        links: parseLinks(block.props.links),
      };
    case 'timeline':
      return {
        type: block.type,
        topicId: block.props.categoryId,
        eventIds: formatEventIds(block.props.itemIds),
      };
    case 'topicList':
      return {
        type: block.type,
        topicId: block.props.categoryId,
        eventIds: formatEventIds(block.props.itemIds),
        isGrouped: block.props.group,
      };
    case 'carousel':
      return {
        type: block.type,
        images: parseImages(block.props.images),
        height: block.props.height,
      };
    case 'essayImage':
      return { type: block.type, ...block.props };
    case 'custom':
      return { type: block.type, ...block.props };
  }
};

type WithoutPlace<T> = T extends unknown ? Omit<T, 'id' | 'children'> : never;

export const parseBlock = (
  block: FormattedBlock
): WithoutPlace<EssayDocumentBlock> => {
  switch (block.type) {
    case 'heading':
      return {
        type: block.type,
        // The schema of a draft checks that it is 1 to 6
        props: { level: block.level as 1 },
        content: parseInline(block),
      };
    case 'paragraph':
    case 'bulletListItem':
      return { type: block.type, props: {}, content: parseInline(block) };
    case 'numberedListItem':
      return {
        type: block.type,
        props: { ...(block.start !== undefined && { start: block.start }) },
        content: parseInline(block),
      };
    case 'sourceQuote':
      return {
        type: block.type,
        props: {
          reference: block.reference,
          links: JSON.stringify(block.links),
          isVerse: block.isVerse,
        },
        content: parseInline(block),
      };
    case 'timeline':
      return {
        type: block.type,
        props: {
          categoryId: block.topicId,
          itemIds: parseEventIds(block.eventIds),
        },
      };
    case 'topicList':
      return {
        type: block.type,
        props: {
          categoryId: block.topicId,
          itemIds: parseEventIds(block.eventIds),
          group: block.isGrouped,
        },
      };
    case 'essayImage': {
      const { url, alt, height } = block;
      return { type: block.type, props: { url, alt, height } };
    }
    case 'carousel':
      return {
        type: block.type,
        props: { images: JSON.stringify(block.images), height: block.height },
      };
    case 'custom':
      return { type: block.type, props: { name: block.name } };
  }
};
