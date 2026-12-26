import { type PropsWithChildren } from 'react';
import { type Footnote } from '~/utils/essay';
import { CategoryProvider } from '~/utils/services/TimelineService';
import { type EventPage } from '~/utils/types/page';
import { type TimelineCategory } from '~/utils/types/timeline';
import { Band, PageTitle } from '../public/band';
import { AnnotationLinkProvider } from './annotation-provider';

type EssayLayoutProps = PropsWithChildren<{
  page: Pick<EventPage, 'title' | 'description'>;
  contents: { id: string; label: string }[];
  footnotes: Footnote[];
  /** Only the topics that the essay uses, since readers download them */
  categories: TimelineCategory[];
}>;

/** Everything around the body of a published essay */
export const EssayLayout = ({
  page,
  contents,
  footnotes,
  categories,
  children,
}: EssayLayoutProps) => (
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
          <CategoryProvider categories={categories}>
            <AnnotationLinkProvider footnotes={footnotes}>
              {children}
            </AnnotationLinkProvider>
          </CategoryProvider>
        </article>
      </div>
    </Band>
  </>
);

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
