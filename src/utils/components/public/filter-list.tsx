interface FilterListProps<T> {
  title: string;
  options: { value: T; name: string; count: number }[];
  selected: T;
  onSelect: (value: T) => void;
  className?: string;
  wide?: boolean;
}

/** A single-choice list of filters with counts */
export const FilterList = <T extends string | number | undefined>({
  title,
  options,
  selected,
  onSelect,
  className = '',
  wide = false,
}: FilterListProps<T>) => (
  <aside
    className={`min-w-0 ${wide ? 'flex-[1_1_250px]' : 'flex-[1_1_220px]'}`}
  >
    <h2 className="mb-2.5 font-semibold">{title}</h2>
    <div className={className}>
      {options.map(({ value, name, count }) => (
        <button
          key={value ?? ''}
          type="button"
          aria-pressed={value === selected}
          onClick={() => onSelect(value)}
          className={`flex min-h-[44px] items-center justify-between gap-3 px-3 py-2 text-left font-medium leading-tight focus-visible:outline-ink ${
            value === selected ? 'bg-ink text-white' : 'hover:bg-tint'
          }`}
        >
          <span>{name}</span>
          <span className="font-normal tabular-nums">{count}</span>
        </button>
      ))}
    </div>
  </aside>
);
