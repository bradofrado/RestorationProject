import { type NextPage } from 'next';
import Link from 'next/link';
import { getCategories } from '~/server/dao/categoriesDAO';
import { getPages } from '~/server/dao/pageDAO';
import { prisma } from '~/server/db';
import { HomeChart } from '~/utils/components/home/home-chart';
import { SiteFooter } from '~/utils/components/page/site-footer';
import { SiteHeader } from '~/utils/components/page/site-header';
import { Band } from '~/utils/components/public/band';
import { EssayList } from '~/utils/components/public/essay-list';
import {
  countLabel,
  getChartYears,
  getFeaturedEvent,
  getYearRange,
} from '~/utils/events';
import { getEvents, getTopics } from '~/utils/get-events';
import { countArchives } from '~/utils/sources';

const sectionHeading = 'font-serif text-4xl leading-[1.15]';

const Index: NextPage = async () => {
  const [categories, pages] = await Promise.all([
    getCategories(prisma),
    getPages({ db: prisma, isPublished: true }),
  ]);
  const events = getEvents(categories);
  const range = getYearRange(events);
  const archives = countArchives(
    events.flatMap(({ sources }) => sources.map(({ archive }) => archive))
  );
  const largestArchive = Math.max(...archives.map(({ count }) => count), 1);

  const years = getChartYears(events).map((year) => {
    const inYear = events.filter((event) => event.year === year);
    const featured = getFeaturedEvent(inYear);
    return {
      year,
      count: inYear.length,
      featured: featured && { date: featured.date, text: featured.text },
    };
  });

  return (
    <div className="flex min-h-screen flex-col">
      <div className="bg-ink text-white">
        <SiteHeader dark />
      </div>
      <main className="flex-1">
        <Band className="bg-ink pt-14 text-white">
          <div className="flex flex-wrap items-end gap-x-16 gap-y-6">
            <h1 className="flex-[1_1_min(560px,100%)] text-balance font-serif text-[clamp(38px,5vw,64px)] leading-[1.1] tracking-[-0.01em]">
              The Restoration told by the actual sources
            </h1>
            <div className="flex flex-[1_1_min(320px,100%)] flex-col items-start gap-[22px]">
              {range && (
                <p className="text-lg leading-[1.55] text-band-muted">
                  {countLabel(events.length, 'event')} from {range.first} to{' '}
                  {range.last}, each one linked to the account it comes from.
                </p>
              )}
              <Link
                href="/timeline"
                className="bg-white px-[22px] py-3 text-[17px] font-semibold text-ink hover:bg-tint focus-visible:outline-white"
              >
                Open the timeline
              </Link>
            </div>
          </div>
          <HomeChart years={years} />
        </Band>
        <Band className="py-[72px]">
          <h2 className={`${sectionHeading} border-b border-rule pb-7`}>
            Essays
          </h2>
          <EssayList pages={pages} clamp />
        </Band>
        <Band className="bg-tint py-[72px]">
          <div className="flex flex-wrap gap-x-24 gap-y-14">
            <section className="flex-[1_1_min(380px,100%)]">
              <h2 className={`${sectionHeading} mb-6`}>Browse by topic</h2>
              <ul>
                {getTopics(categories, events).map(({ id, name, count }) => (
                  <li key={id} className="border-t border-rule">
                    <Link
                      href={`/timeline?topic=${id}`}
                      className="flex min-h-[46px] items-center justify-between gap-4 py-2.5 text-[17px] hover:text-red"
                    >
                      <span>{name}</span>
                      <span className="tabular-nums text-grey">{count}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
            <section className="flex-[1_1_min(380px,100%)]">
              <h2 className={`${sectionHeading} mb-6`}>
                Where the accounts come from
              </h2>
              <ul className="flex flex-col gap-5">
                {archives.map(({ name, count }) => (
                  <li key={name}>
                    <div className="mb-1.5 flex justify-between gap-4">
                      <span>{name}</span>
                      <span className="tabular-nums">{count}</span>
                    </div>
                    <div className="h-2.5 bg-track">
                      <div
                        className="h-full bg-ink"
                        style={{ width: `${(count / largestArchive) * 100}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
              <p className="mb-3 mt-10 text-[17px] leading-[1.6]">
                Some of this history is uncomfortable. It is here too, with its
                context and its source, so you can weigh it yourself.
              </p>
              <Link
                href="/sources"
                className="inline-flex min-h-[44px] items-center font-semibold text-red underline underline-offset-4 hover:text-red-dark"
              >
                See every source
              </Link>
            </section>
          </div>
        </Band>
      </main>
      <SiteFooter />
    </div>
  );
};

export default Index;
