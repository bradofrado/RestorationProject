import { getDocumentEssay } from '~/utils/essay-document/essay';
import {
  type EssayDocumentBlock,
  flattenBlocks,
} from '~/utils/essay-document/schema';
import { type EventPage } from '~/utils/types/page';
import { type TimelineCategory } from '~/utils/types/timeline';
import { DocumentBlocks } from './document-blocks';
import { EssayLayout } from './essay-layout';
import { FootnoteList } from './footnotes';

interface RenderDocumentProps {
  page: Pick<EventPage, 'title' | 'description'>;
  blocks: EssayDocumentBlock[];
  categories: TimelineCategory[];
}

/** An essay that is stored as a document */
export const RenderDocument = ({
  page,
  blocks,
  categories,
}: RenderDocumentProps) => {
  const { nodes, contents, footnotes } = getDocumentEssay(
    page,
    blocks,
    categories
  );
  const usedIds = new Set(
    flattenBlocks(blocks).map(
      ({ props }) => 'categoryId' in props && props.categoryId
    )
  );

  return (
    <EssayLayout
      page={page}
      contents={contents}
      footnotes={footnotes}
      categories={categories.filter(({ id }) => usedIds.has(id))}
    >
      <DocumentBlocks nodes={nodes} />
      {footnotes.length > 0 && (
        <div>
          <FootnoteList title="Footnotes" footnotes={footnotes} />
        </div>
      )}
    </EssayLayout>
  );
};
