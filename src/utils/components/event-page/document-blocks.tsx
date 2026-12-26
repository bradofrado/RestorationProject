'use client';

import { type EssayNode, splitVerses } from '~/utils/essay-document/essay';
import { parseLinks } from '~/utils/essay-document/schema';
import { PublishedHeader } from '../blocks/header/header';
import { QuoteCard } from './display-list';
import { DocumentText } from './document-text';
import { SettingsBlock } from './settings-block';

type NodeOf<T extends EssayNode['type']> = Extract<EssayNode, { type: T }>;

/** The body of a published document */
export const DocumentBlocks = ({ nodes }: { nodes: EssayNode[] }) => (
  <>
    {nodes.map((node, i) => (
      <Node key={i} node={node} />
    ))}
  </>
);

const Node = ({ node }: { node: EssayNode }) => {
  switch (node.type) {
    case 'heading':
      return (
        <div className="scroll-mt-6 [&:not(:first-child)]:mt-8">
          <PublishedHeader id={node.id} level={node.level}>
            <DocumentText content={node.content} />
          </PublishedHeader>
        </div>
      );
    case 'paragraph':
      return (
        <p className="py-2 [overflow-wrap:anywhere]">
          <DocumentText content={node.content} />
        </p>
      );
    case 'list':
      return <List {...node} />;
    case 'quotes':
      return node.quotes.length > 1 ? (
        <div className="flex flex-wrap gap-5">
          {node.quotes.map((quote, i) => (
            <div key={i} className="flex min-w-0 flex-[1_1_min(280px,100%)]">
              <Quote quote={quote} />
            </div>
          ))}
        </div>
      ) : (
        <div>
          <Quote quote={node.quotes[0]!} />
        </div>
      );
    case 'settings':
      return (
        <div>
          <SettingsBlock block={node.block} />
        </div>
      );
    case 'indented':
      return (
        <div className="flex flex-col gap-6 pl-6">
          <DocumentBlocks nodes={node.nodes} />
        </div>
      );
  }
};

const List = ({ isNumbered, start, items }: NodeOf<'list'>) => {
  const Component = isNumbered ? 'ol' : 'ul';
  return (
    <Component
      start={isNumbered ? start : undefined}
      className={`${
        isNumbered ? 'list-decimal' : 'list-disc'
      } space-y-2 py-2 pl-6 sm:px-10`}
    >
      {items.map(({ content, nodes }, i) => (
        <li key={i} className="[overflow-wrap:anywhere]">
          <DocumentText content={content} />
          <DocumentBlocks nodes={nodes} />
        </li>
      ))}
    </Component>
  );
};

const Quote = ({ quote }: { quote: NodeOf<'quotes'>['quotes'][number] }) => {
  const { reference, links, isVerse } = quote.props;
  return (
    <QuoteCard source={reference} links={parseLinks(links)}>
      {isVerse ? (
        splitVerses(quote.content).map((verse, i) => (
          <span className="block [&:not(:first-child)]:mt-2" key={i}>
            <DocumentText content={verse} />
          </span>
        ))
      ) : (
        <DocumentText content={quote.content} />
      )}
    </QuoteCard>
  );
};
