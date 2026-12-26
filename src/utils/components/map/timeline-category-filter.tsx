import { type TimelineCategory } from '~/utils/types/timeline';
import Button from '../base/buttons/button';
import Label from '../base/label';

type TimelineCategoryFilterProps<T extends keyof TimelineCategory> = {
  categories: TimelineCategory[];
  filtered: TimelineCategory[T][];
  onChange: (key: TimelineCategory[T], metaKey: boolean) => void;
  filterKey: T;
};
export const TimelineCategoryFilter = <T extends keyof TimelineCategory>({
  categories,
  filtered,
  onChange,
  filterKey,
}: TimelineCategoryFilterProps<T>) => {
  const onClick = (
    e: React.MouseEvent<HTMLButtonElement>,
    key: TimelineCategory[T]
  ) => {
    onChange(key, e.metaKey || e.ctrlKey);
  };
  return (
    <div className="flex flex-col">
      <Label
        label="Categories"
        className="grow"
        tooltip="Ctrl/Cmd + click to select single category"
      >
        <div className="flex flex-wrap gap-2">
          {categories.map((category, i) => (
            <Button
              key={i}
              mode={
                filtered.indexOf(category[filterKey]) > -1
                  ? 'secondary'
                  : 'other'
              }
              backgroundColor={category.color}
              onClick={(e: React.MouseEvent<HTMLButtonElement>) =>
                onClick(e, category[filterKey])
              }
            >
              {category.name}
            </Button>
          ))}
        </div>
      </Label>
    </div>
  );
};
