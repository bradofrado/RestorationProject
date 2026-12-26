import { countLabel } from '~/utils/events';

export interface YearBar<T> {
  value: T;
  /** The year or years, read out before the number of events */
  label: string;
  count: number;
  tick?: string;
}

interface YearChartProps<T> {
  bars: YearBar<T>[];
  selected: T;
  onSelect: (value: T) => void;
  /** Height of the chart in pixels, with a little space above the tallest bar */
  height: number;
  /** For charts where a year without events has nothing to show */
  disableEmpty?: boolean;
  className?: string;
}

/** One bar per year on an ink band. Each bar is a button that picks its year. */
export const YearChart = <T extends string | number>({
  bars,
  selected,
  onSelect,
  height,
  disableEmpty = false,
  className = '',
}: YearChartProps<T>) => {
  const largest = Math.max(...bars.map((bar) => bar.count), 1);

  return (
    <div className={className}>
      <div
        role="group"
        aria-label="Events by year"
        className="flex items-end border-b border-band-line"
        style={{ height }}
      >
        {bars.map(({ value, label, count }) => (
          <button
            key={value}
            type="button"
            aria-label={`${label}, ${countLabel(count, 'event')}`}
            aria-pressed={value === selected}
            disabled={disableEmpty && count === 0}
            onClick={() => onSelect(value)}
            className="group flex h-full min-w-0 flex-1 flex-col justify-end px-[clamp(1px,0.25vw,4px)]"
          >
            <span
              className={
                value === selected
                  ? 'bg-red-light'
                  : 'bg-bar group-hover:bg-band-muted'
              }
              style={{ height: `${(count / largest) * 90}%` }}
            />
          </button>
        ))}
      </div>
      <div
        aria-hidden="true"
        className="flex pt-2 text-sm tabular-nums text-band-muted"
      >
        {bars.map(({ value, tick }) => (
          <span
            key={value}
            className="flex min-w-0 flex-1 justify-center whitespace-nowrap last:justify-end"
          >
            {tick}
          </span>
        ))}
      </div>
    </div>
  );
};
