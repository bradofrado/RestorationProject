'use client';

import {
  createContext,
  useContext,
  type PropsWithChildren,
  useCallback,
  useMemo,
  useRef,
  type RefObject,
} from 'react';
import { type Footnote } from '~/utils/essay';
import { type Annotation } from '~/utils/types/annotation';
import { annotationKey } from '../blocks/annotation/inline-annotations';

const AnnotationLinkContext = createContext<{
  annotationLinksRef: RefObject<Record<string, number>>;
  updateAnnotationLink: (link: Annotation) => number;
  footnotes?: Footnote[];
}>({ annotationLinksRef: { current: {} }, updateAnnotationLink: () => 0 });

type AnnotationProviderProps = PropsWithChildren<{
  /**
   * The numbered notes of a published essay. Citations then link to these
   * instead of opening a popover, and blocks ignore their saved colors.
   */
  footnotes?: Footnote[];
}>;

export const AnnotationLinkProvider = ({
  children,
  footnotes,
}: AnnotationProviderProps) => {
  const annotationLinksRef = useRef<Record<string, number>>({});
  const numbers = useMemo(
    () => footnotes && new Map(footnotes.map((x) => [x.key, x.number])),
    [footnotes]
  );

  const updateAnnotationLink = useCallback(
    (annotation: Annotation) => {
      if (numbers) return numbers.get(annotationKey(annotation)) ?? 0;

      const max = (vals: number[]) => {
        const sorted = vals.slice().sort((a, b) => b - a);
        return sorted[0] || 0;
      };

      const link = JSON.stringify(annotation);

      if (annotationLinksRef.current[link]) {
        return annotationLinksRef.current[link];
      }

      const nextVal: number =
        max(Object.values(annotationLinksRef.current)) + 1;
      annotationLinksRef.current[link] = nextVal;

      return nextVal;
    },
    [annotationLinksRef, numbers]
  );

  return (
    <AnnotationLinkContext.Provider
      value={{ annotationLinksRef, updateAnnotationLink, footnotes }}
    >
      {children}
    </AnnotationLinkContext.Provider>
  );
};

export const useAnnotationLink = () => {
  const { annotationLinksRef, updateAnnotationLink, footnotes } = useContext(
    AnnotationLinkContext
  );

  return {
    annotate: updateAnnotationLink,
    annotationLinksRef,
    footnotes,
    isPublished: footnotes !== undefined,
  };
};
