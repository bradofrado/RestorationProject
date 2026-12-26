import { createContext } from 'react';
import { annotationKey } from '../blocks/annotation/inline-annotations';
import { type Annotation } from '~/utils/types/annotation';

export interface FootnoteForm {
  footnote: Annotation;
  /** Where on the screen the popup points to */
  getRect: () => DOMRect;
  onSave: (footnote: Required<Annotation>) => void;
  /** Left out when the footnote is new */
  onDelete?: () => void;
}

export const FootnoteContext = createContext<{
  getNumber: (footnote: Annotation) => number | undefined;
  openForm: (form: FootnoteForm) => void;
}>({ getNumber: () => undefined, openForm: () => undefined });

export const createGetNumber = (
  footnotes: { key: string; number: number }[]
) => {
  const numbers = new Map(footnotes.map(({ key, number }) => [key, number]));
  return (footnote: Annotation) => numbers.get(annotationKey(footnote));
};
