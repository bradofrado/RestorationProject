import { Fragment } from 'react';
import { type Annotation as AnnotationType } from '~/utils/types/annotation';
import { useAnnotationLink } from '../event-page/annotation-provider';
import { FootnoteLink } from '../event-page/footnotes';
import { Annotation } from './annotation';

/** Footnote numbers in a published essay, and popovers in the editor */
export const Citations = ({ links }: { links: AnnotationType[] }) => {
  const { annotate, isPublished } = useAnnotationLink();
  if (!links.length) return null;

  if (!isPublished) {
    return (
      <span>
        {links.map((link, i) => (
          <Annotation link={link} key={i} linkNumber={annotate(link)} />
        ))}
      </span>
    );
  }

  const numbers = Array.from(new Set(links.map(annotate)));
  return (
    <sup className="relative -top-[0.4em] ml-[3px] align-baseline font-sans text-[13px] font-semibold leading-none text-red">
      {numbers.map((number, i) => (
        <Fragment key={number}>
          {i > 0 && ', '}
          <FootnoteLink number={number} />
        </Fragment>
      ))}
    </sup>
  );
};
