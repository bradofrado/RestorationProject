import { decode } from 'entities';
import { type Annotation, annotationSchema } from '~/utils/types/annotation';
import { jsonParse } from '~/utils/utils';
import { inlineAnnotationRegex } from './constants';

/**
 * Reads the text between the brackets of an inline citation, which is either
 * JSON or only a URL. Other words in brackets, such as "[sic]", give null.
 */
export const parseInlineAnnotation = (text: string): Annotation | null => {
  for (const json of [text, decode(text)]) {
    const result = jsonParse(annotationSchema).safeParse(json);
    if (result.success) return result.data;
  }
  return /^\s*(https?:\/\/|[\w-]+(\.[\w-]+)+\/)\S*\s*$/.test(text)
    ? { link: text.trim() }
    : null;
};

export const findInlineAnnotations = (text: string): Annotation[] =>
  Array.from(text.matchAll(inlineAnnotationRegex)).flatMap(
    (match) => parseInlineAnnotation(match[1] ?? '') ?? []
  );

/** The same for every citation of one link with one note */
export const annotationKey = ({ link, note }: Annotation) =>
  JSON.stringify([link, note || '']);
