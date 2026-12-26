import { type EssayBlock, getEssay } from '~/utils/essay';
import { CategoryProvider } from '~/utils/services/TimelineService';
import { type EventPage } from '~/utils/types/page';
import { type TimelineCategory } from '~/utils/types/timeline';
import { HeaderBlock } from '../blocks/header/header';
import { publishedComponents } from '../blocks/utils/published-components';
import { Band, PageTitle } from '../public/band';
import { AnnotationLinkProvider } from './annotation-provider';

interface RenderPageProps {
  page: EventPage;
  categories: TimelineCategory[];
}

/** A published essay */
export const RenderPage = ({ page, categories }: RenderPageProps) => {
  const { blocks, contents, footnotes } = getEssay(page, categories);
  const usedIds = new Set(blocks.map(({ data }) => Number(data?.content)));

  return (
    <>
      <Band className="bg-ink py-16 text-white">
        <div className="flex flex-wrap items-end gap-x-16 gap-y-6">
          <PageTitle className="flex-[1_1_min(480px,100%)]">
            {page.title}
          </PageTitle>
          <p className="flex-[1_1_min(380px,100%)] text-lg leading-[1.6] text-band-text">
            {page.description}
          </p>
        </div>
      </Band>
      <Band className="pb-[88px] pt-14">
        <div className="flex flex-wrap gap-x-[88px] gap-y-8">
          <div className="flex-[1_1_190px] empty:hidden">
            {contents.length > 1 && <Contents contents={contents} />}
          </div>
          <article className="flex min-w-0 max-w-[780px] flex-[999_1_min(620px,100%)] flex-col gap-6 font-serif text-[19px] leading-[1.7]">
            <CategoryProvider
              categories={categories.filter(({ id }) => usedIds.has(id))}
            >
              <AnnotationLinkProvider footnotes={footnotes}>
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
              </AnnotationLinkProvider>
            </CategoryProvider>
          </article>
        </div>
      </Band>
    </>
  );
};

const Contents = ({
  contents,
}: {
  contents: { id: string; label: string }[];
}) => (
  <nav aria-label="In this essay">
    <p className="mb-1.5 font-semibold">In this essay</p>
    <ul>
      {contents.map(({ id, label }) => (
        <li key={id}>
          <a
            href={`#${id}`}
            className="inline-flex min-h-[44px] items-center underline-offset-4 hover:underline"
          >
            {label}
          </a>
        </li>
      ))}
    </ul>
  </nav>
);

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
