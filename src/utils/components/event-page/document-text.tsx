import { Fragment, type ReactNode } from 'react';
import { type Inline, isWebLink } from '~/utils/essay-document/schema';
import { type Annotation } from '~/utils/types/annotation';
import { Citations } from '../Timeline/citations';

type TextItem = Extract<Inline, { type: 'text' }>;

const StyledText = ({ text, styles }: TextItem) => {
  let node: ReactNode = text.split('\n').map((line, i) => (
    <Fragment key={i}>
      {i > 0 && <br />}
      {line}
    </Fragment>
  ));
  if (styles.italic) node = <i>{node}</i>;
  if (styles.bold) node = <b>{node}</b>;
  return <>{node}</>;
};

const isSpace = (item: Inline) => item.type === 'text' && !item.text.trim();

/** Text of a document, with its links and the numbers of its footnotes */
export const DocumentText = ({ content }: { content: Inline[] }) => {
  const nodes: ReactNode[] = [];
  let citations: Annotation[] = [];

  content.forEach((item, i) => {
    const next = content[i + 1];
    if (item.type === 'footnote') {
      citations.push(item.props);
      // Citations side by side share one superscript
      if (next?.type === 'footnote') return;
      if (next && isSpace(next) && content[i + 2]?.type === 'footnote') return;
      nodes.push(<Citations links={citations} />);
      citations = [];
      return;
    }
    if (citations.length) return;

    if (item.type === 'text') {
      nodes.push(<StyledText {...item} />);
      return;
    }
    const text = item.content.map((part, i) => (
      <StyledText key={i} {...part} />
    ));
    nodes.push(
      isWebLink(item.href) ? (
        <a
          href={item.href}
          target="_blank"
          rel="noreferrer"
          className="text-red underline underline-offset-[3px] hover:text-red-dark"
        >
          {text}
        </a>
      ) : (
        text
      )
    );
  });

  return (
    <>
      {nodes.map((node, i) => (
        <Fragment key={i}>{node}</Fragment>
      ))}
    </>
  );
};
