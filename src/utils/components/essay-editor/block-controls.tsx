import { useId, useState, type PropsWithChildren } from 'react';
import Dropdown from '../base/dropdown';
import { type DropdownItem } from '../base/dropdown';

/** The settings above a block, which readers do not see */
export const BlockControls = ({ children }: PropsWithChildren) => (
  <div className="mb-3 flex w-full flex-wrap items-center gap-2 rounded-md bg-tint p-2 font-sans text-sm leading-normal">
    {children}
  </div>
);

interface ControlDropdownProps<T> {
  label: string;
  placeholder?: string;
  value: T;
  items: DropdownItem<T>[];
  onChange: (value: T) => void;
}

export const ControlDropdown = <T extends string | number>({
  label,
  placeholder,
  value,
  items,
  onChange,
}: ControlDropdownProps<T>) => (
  <div role="group" aria-label={label} className="flex items-center gap-2">
    <span className="font-medium">{label}</span>
    <Dropdown
      items={items}
      initialValue={value}
      onChange={({ id }) => id !== value && onChange(id)}
      // Opens outside the editor, so the editor does not get its key presses
      anchor="bottom start"
    >
      {placeholder}
    </Dropdown>
  </div>
);

interface ControlInputProps {
  label: string;
  value: string;
  /** Called when the person is done typing, so that undo reverts all of it */
  onChange: (value: string) => void;
  className?: string;
  type?: 'text' | 'number';
}

export const ControlInput = ({
  label,
  value,
  onChange,
  className,
  type = 'text',
}: ControlInputProps) => {
  const id = useId();
  const [text, setText] = useState<string>();

  const onCommit = () => {
    if (text !== undefined && text !== value) onChange(text);
    setText(undefined);
  };

  return (
    <span className="flex items-center gap-2">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <input
        id={id}
        type={type}
        className={`rounded-md border border-gray-300 px-2 py-1 text-sm text-gray-900 ${
          className ?? ''
        }`}
        value={text ?? value}
        onChange={(e) => setText(e.target.value)}
        onBlur={onCommit}
        onKeyDown={(e) => e.key === 'Enter' && onCommit()}
      />
    </span>
  );
};

const MAX_HEIGHT = 2000;

export const HeightInput = ({
  height,
  onChange,
}: {
  height: number;
  onChange: (height: number) => void;
}) => (
  <ControlInput
    label="Height"
    type="number"
    className="w-20"
    value={String(height)}
    onChange={(value) => {
      const next = Math.round(Number(value));
      if (next > 0) onChange(Math.min(next, MAX_HEIGHT));
    }}
  />
);
