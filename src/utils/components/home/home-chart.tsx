'use client';

import { useState } from 'react';
import { countLabel, DEFAULT_YEAR, type PublicEvent } from '~/utils/events';
import { YearChart } from '../public/year-chart';

export interface HomeYear {
  year: number;
  count: number;
  featured?: Pick<PublicEvent, 'date' | 'text'>;
}

/** The chart on the home page, with one event from the chosen year below it */
export const HomeChart = ({ years }: { years: HomeYear[] }) => {
  const [year, setYear] = useState(
    years.some((x) => x.year === DEFAULT_YEAR) ? DEFAULT_YEAR : years[0]?.year
  );
  const selected = years.find((x) => x.year === year);
  if (!selected) return null;

  const { count, featured } = selected;

  return (
    <>
      <YearChart
        bars={years.map(({ year, count }) => ({
          value: year,
          label: String(year),
          count,
          tick: year % 5 === 0 ? String(year) : undefined,
        }))}
        selected={selected.year}
        onSelect={setYear}
        height={230}
        className="mt-14"
      />
      <div
        aria-live="polite"
        className="flex min-h-[435px] flex-wrap content-start gap-x-12 gap-y-3 pb-12 pt-8 sm:min-h-[315px] lg:min-h-[229px] xl:min-h-[200px]"
      >
        <p className="font-serif text-[40px] leading-[1.1] text-red-light">
          {selected.year}
        </p>
        <div className="flex flex-[1_1_min(480px,100%)] flex-col gap-1.5">
          <p className="text-[15px] text-band-muted">
            {featured
              ? `${countLabel(count, 'event')}. ${featured.date}:`
              : 'No events recorded this year.'}
          </p>
          {featured && (
            <p className="text-pretty font-serif text-xl leading-normal">
              {featured.text}
            </p>
          )}
        </div>
      </div>
    </>
  );
};
