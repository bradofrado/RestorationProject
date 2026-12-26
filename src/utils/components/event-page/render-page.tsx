import { type EssayBlock, getEssay } from '~/utils/essay';
import { type EventPage } from '~/utils/types/page';
import { type TimelineCategory } from '~/utils/types/timeline';
import { HeaderBlock } from '../blocks/header/header';
import { publishedComponents } from '../blocks/utils/published-components';
import { EssayLayout } from './essay-layout';

interface RenderPageProps {
  page: EventPage;
  categories: TimelineCategory[];
}

/** An essay that is still stored as old blocks */
export const RenderPage = ({ page, categories }: RenderPageProps) => {
  const { blocks, contents, footnotes } = getEssay(page, categories);
  const usedIds = new Set(blocks.map(({ data }) => Number(data?.content)));

  return (
    <EssayLayout
      page={page}
      contents={contents}
      footnotes={footnotes}
      categories={categories.filter(({ id }) => usedIds.has(id))}
    >
      {groupQuotes(blocks).map((group, i) =>
        group.length > 1 ? (
          <div key={i} className="flex flex-wrap gap-5">
            {group.map(({ block, index }) => (
              <Block
                key={index}
                block={block}
                index={index}
                className="flex min-w-0 flex-[1_1_min(280px,100%)]"
              />
            ))}
          </div>
        ) : (
          group.map(({ block, index }) => (
            <Block key={index} block={block} index={index} />
          ))
        )
      )}
    </EssayLayout>
  );
};

type IndexedBlock = { block: EssayBlock; index: number };

/** Puts quotes that follow each other together, so their cards share a row */
const groupQuotes = (blocks: EssayBlock[]) =>
  blocks.reduce<IndexedBlock[][]>((groups, block, index) => {
    const last = groups[groups.length - 1];
    if (block.component === 'Quote' && last?.[0]?.block.component === 'Quote') {
      last.push({ block, index });
    } else {
      groups.push([{ block, index }]);
    }
    return groups;
  }, []);

const Block = ({
  block,
  index,
  className,
}: IndexedBlock & { className?: string }) => {
  if (block.component === 'Header') {
    return (
      <div
        data-testid={`custom-component-${index}`}
        className="scroll-mt-6 [&:not(:first-child)]:mt-8"
      >
        <HeaderBlock id={block.headerId} data={block.data} />
      </div>
    );
  }

  const Component = publishedComponents[block.component];
  return (
    <div data-testid={`custom-component-${index}`} className={className}>
      <Component data={block.data} />
    </div>
  );
};
