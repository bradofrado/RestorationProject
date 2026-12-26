'use client';

import { type FC, useEffect, useState } from 'react';
import { type EditableDeleteableComponentProps } from '~/utils/components/edit/editable';
import { type PolymorphicComponentProps } from '~/utils/types/polymorphic';
import Button from '~/utils/components/base/buttons/button';
import { getClass } from '~/utils/utils';
import { describeEditError } from './describe-edit-error';
type DirtComponentOtherProps = {
  showCancel?: boolean;
  overrideDelete?: boolean;
  overrideEdit?: boolean;
  dirty?: boolean;
  dataTestId?: string;
};
type DirtyComponentProps<
  K,
  T extends EditableDeleteableComponentProps<K>
> = PolymorphicComponentProps<FC<T>, DirtComponentOtherProps>;
type DirtyState<T> =
  | {
      state: false;
    }
  | ({
      state: true;
    } & DirtyType<T>);

type DirtyType<T> =
  | {
      type: 'edit';
      data: T;
    }
  | {
      type: 'delete';
    };

export const DirtyComponent = <
  K,
  T extends EditableDeleteableComponentProps<K>
>({
  as,
  onDelete: onDeleteProps,
  onEdit: onEditProps,
  data,
  dirty = false,
  overrideDelete,
  overrideEdit,
  showCancel = true,
  dataTestId,
  ...rest
}: DirtyComponentProps<K, T>) => {
  const [dirtyState, setDirtyState] = useState<DirtyState<K>>(
    dirty ? { state: true, type: 'edit', data } : { state: false }
  );
  const [currData, setCurrData] = useState<K>(data);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => setCurrData(data), [data]);

  const onDelete = () => {
    if (overrideDelete) {
      onDeleteProps();
    } else {
      setDirtyState({ state: true, type: 'delete' });
    }
  };

  const onEdit = (data: K) => {
    if (overrideEdit) {
      onEditProps(data);
    } else {
      setDirtyState({ state: true, type: 'edit', data });
    }
    setCurrData(data);
  };

  const onSave = async () => {
    if (!dirtyState.state) return;
    setIsSaving(true);
    setError(undefined);
    try {
      // These can return a promise, and what was typed stays until it is saved
      await Promise.resolve(
        dirtyState.type == 'edit'
          ? onEditProps(dirtyState.data)
          : onDeleteProps()
      );
      setDirtyState({ state: false });
    } catch (error) {
      setError(describeEditError(error));
    }
    setIsSaving(false);
  };

  const onCancel = () => {
    setCurrData(data);
    setError(undefined);
    setDirtyState({ state: false });
  };

  const Component = as || 'span';
  const componentProps = {
    onDelete,
    onEdit,
    data: currData,
    ...rest,
  } as unknown as T;
  return (
    <div className="relative" data-testid={dataTestId}>
      {dirtyState.state && dirtyState.type === 'delete' && (
        <div
          className="absolute left-0 top-0 z-10 h-full w-full rounded-xl bg-red-200 opacity-50"
          data-testid="dirty-state-delete"
        ></div>
      )}
      <fieldset disabled={isSaving}>
        <Component {...componentProps} />
      </fieldset>
      {error && (
        <p role="alert" className="mx-4 my-1 text-red">
          {error}
        </p>
      )}
      {dirtyState.state && (
        <div
          className={getClass(
            'z-10 mx-4 my-1 text-right',
            dirtyState.type === 'delete' ? 'relative' : ''
          )}
        >
          {showCancel && (
            <Button
              className="mx-1"
              mode="secondary"
              disabled={isSaving}
              onClick={onCancel}
            >
              Cancel
            </Button>
          )}
          <Button
            mode="primary"
            disabled={isSaving}
            onClick={() => void onSave()}
          >
            Save
          </Button>
        </div>
      )}
    </div>
  );
};

export const defaultDirtyProps = (isNew: boolean) => ({
  dirty: isNew,
  overrideDelete: isNew,
  showCancel: !isNew,
});
