import Dropdown, { type DropdownItem } from './dropdown';

interface SelectDropdownProps<T extends string> {
  /** Read out with the value. Show it next to the dropdown where needed. */
  label: string;
  value: T;
  items: DropdownItem<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
  className?: string;
}

/** Picks one of a few values. Use this instead of a native select. */
export const SelectDropdown = <T extends string>({
  label,
  value,
  items,
  onChange,
  disabled,
  className = 'px-3 py-1.5 text-sm',
}: SelectDropdownProps<T>) => (
  <Dropdown
    label={label}
    items={items}
    initialValue={value}
    onChange={({ id }) => id !== value && onChange(id)}
    disabled={disabled}
    // Scrolls when long, and is not cut off by what is around it
    anchor="bottom start"
    className={`inline-flex items-center justify-between rounded-md border border-gray-300 bg-white font-normal text-gray-900 disabled:cursor-not-allowed disabled:text-grey ${className}`}
  >
    {/* Dropdown shows this for an empty value, such as "All" */}
    {items.find(({ id }) => id === value)?.name}
  </Dropdown>
);
