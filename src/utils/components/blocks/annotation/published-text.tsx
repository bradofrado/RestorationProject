import { decode } from 'entities';
import { Fragment, type ReactNode } from 'react';
import { type Annotation } from '~/utils/types/annotation';
import { Citations } from '../../Timeline/citations';
import { parseInlineAnnotation } from './inline-annotations';

/** Text of a published essay, with bold words and links to its footnotes */
export const PublishedText = ({ text }: { text: string }) => {
  const nodes: ReactNode[] = [];
  let isBold = false;
  let citations: Annotation[] = [];

  const addCitations = () => {
    if (citations.length) nodes.push(<Citations links={citations} />);
    citations = [];
  };

  for (const part of text.split(/(<\/?b>|\[[^\[\]]*\])/)) {
    if (part === '<b>' || part === '</b>') {
      isBold = part === '<b>';
      continue;
    }

    const citation = part.startsWith('[')
      ? parseInlineAnnotation(part.slice(1, -1))
      : null;
    if (citation) {
      citations.push(citation);
      continue;
    }

    // Citations side by side share one superscript
    if (!part || (citations.length && !part.trim())) continue;

    addCitations();
    // The text shows up in the db as "&amp;", so we need to decode it
    nodes.push(isBold ? <b>{decode(part)}</b> : decode(part));
  }
  addCitations();

  return (
    <>
      {nodes.map((node, i) => (
        <Fragment key={i}>{node}</Fragment>
      ))}
    </>
  );
};
