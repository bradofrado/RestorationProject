'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { getDateType, getToday, withDateType } from '~/utils/event-date';
import Dropdown from '~/utils/components/base/dropdown';
import {
  type ItemAction,
  type DropdownItem,
} from '~/utils/components/base/dropdown';
import { useGetPages } from '~/utils/services/EventPageService';
import {
  useCategoryMutations,
  useGetCategories,
  useTimelineMutations,
} from '~/utils/services/TimelineService';
import {
  type TimelineCategorySchemaBase,
  type RestorationTimelineItem,
  type TimelineCategory,
} from '~/utils/types/timeline';
import { useChangeProperty, groupByDistinct } from '~/utils/utils';
import Panel from '~/utils/components/base/panel';
import AddRemove from '~/utils/components/base/addremove';
import Input from '~/utils/components/base/input';
import EditItemsButtons from '~/utils/components/edit/edit-items-buttons';
import Label from '~/utils/components/base/label';
import ColorPicker from '~/utils/components/base/color-picker';
import { DateRangePicker } from '~/utils/components/base/calendar/date-picker';
import { RemoveField } from '../base/remove-field';
import { type EditableDeleteableComponentProps } from './editable';
import { describeEditError } from './describe-edit-error';
import { DirtyComponent, defaultDirtyProps } from './dirty-component';
import { getChanges, toEventFields, toTopicFields } from './timeline-changes';
import Modal from '../base/modal';
import Button from '../base/buttons/button';
import { ListSkeleton } from '../base/skeleton';
import { DEFAULT_TOPIC_COLOR, type HexColor } from '~/utils/types/colors';
import { MapSelector } from '../base/map-selector';
import { type MapImage, maps } from '~/utils/types/maps';
import Image from 'next/image';
import Link from 'next/link';
import { TimelineDateType } from '@prisma/client';
import { useRouter, useSearchParams } from 'next/navigation';
import { AnnotationList } from './annotation-list';
import { type Annotation } from '~/utils/types/annotation';
import { getHistoryUrl } from '~/utils/types/history';

type Position = { x: number; y: number };

export const EditTimelineItems = () => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [category, setCategory] = useState<TimelineCategory>();
  /** The topic as it was loaded, to know what changed */
  const [savedCategory, setSavedCategory] = useState<TimelineCategory>();
  const [error, setError] = useState<string>();
  const selectCategory = (category: TimelineCategory | undefined) => {
    setCategory(category);
    setSavedCategory(category);
    setError(undefined);
  };
  const changeProperty = useChangeProperty<TimelineCategory>(setCategory);
  const { update, create, deletem } = useCategoryMutations();
  const {
    update: updateItem,
    create: createItem,
    deletem: deleteItem,
  } = useTimelineMutations();
  const pageQuery = useGetPages();
  const categoryQuery = useGetCategories({ includeDeleted: true });
  const id = useMemo(() => {
    return searchParams.get('id');
  }, [searchParams]);

  const setId = useCallback(
    (id: string | undefined) => {
      if (!id) {
        router.push('/edit/timelines');
        return;
      }
      router.push(`/edit/timelines?id=${id}`);
    },
    [router]
  );

  useEffect(() => {
    if (categoryQuery.data && !category) {
      selectCategory(categoryQuery.data.find((x) => x.id === Number(id)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryQuery.data]);

  if (pageQuery.isError || categoryQuery.isError) return <></>;
  if (pageQuery.isLoading || categoryQuery.isLoading) return <ListSkeleton />;
  const pages = pageQuery.data;
  const categories = categoryQuery.data;
  const categoriesGroup = groupByDistinct(categories, 'id');
  const categoryNames: DropdownItem<number>[] = categories.map((x) => ({
    name: x.isDeleted ? `[Deleted] ${x.name}` : x.name,
    id: x.id,
  }));

  const onAdd = () => {
    const newCategory: TimelineCategory = {
      id: -1,
      version: 0,
      name: 'New Category',
      pageId: pages[0]?.id ?? null,
      items: [],
      color: DEFAULT_TOPIC_COLOR,
    };
    selectCategory(newCategory);
  };

  /** Shows what went wrong, and keeps what was typed */
  const run = async (action: () => Promise<void>) => {
    setError(undefined);
    try {
      await action();
    } catch (error) {
      setError(describeEditError(error));
    }
  };

  const onSave = () =>
    run(async () => {
      if (!category || !savedCategory) return;

      const fields = toTopicFields(category);
      if (category.id < 0) {
        selectCategory(await create.mutateAsync(fields));
        return;
      }
      const changes = getChanges(toTopicFields(savedCategory), fields);
      if (Object.keys(changes).length === 0) return;
      const saved = await update.mutateAsync({
        ...changes,
        id: category.id,
        version: category.version,
      });
      setSavedCategory(saved);
      // Keeps the events that are being edited here, with their versions
      setCategory((current) => current && { ...saved, items: current.items });
    });

  const onClear = () => {
    selectCategory(undefined);
    setId(undefined);
  };

  const onDelete = () =>
    run(async () => {
      if (!category || category.id < 0) return;

      const isDeleted = !category.isDeleted;
      await deletem.mutateAsync({ id: category.id, isDeleted });
      // If someone else changed the topic too, this is not its version, and the
      // next save is refused
      const version = category.version + 1;
      setCategory((current) => current && { ...current, isDeleted, version });
    });

  const onChange: ItemAction<number> = (item) => {
    const category = categoriesGroup[item.id];
    selectCategory(category);
    setId(category?.id.toString());
  };

  const onPageChange: ItemAction<string> = (value) => {
    if (!category) return;
    changeProperty(category, 'pageId', value.id);
  };

  const onPageRemove = () => {
    if (!category) return;
    changeProperty(category, 'pageId', null);
  };

  const changeItems = (
    change: (items: RestorationTimelineItem[]) => RestorationTimelineItem[]
  ) =>
    // Other events can have been saved while this one was
    setCategory(
      (current) => current && { ...current, items: change(current.items) }
    );

  const onItemDelete = async ({ id }: RestorationTimelineItem) => {
    if (id > 0) await deleteItem.mutateAsync(id);
    changeItems((items) => items.filter((item) => item.id !== id));
  };

  const onItemAdd = () => {
    if (!category) return;
    const copy = category.items.slice();
    const maxId =
      category.items.length > 0
        ? Math.max(...category.items.map((x) => x.id))
        : 0;
    copy.push({
      // Only to tell unsaved events apart here. It is never sent.
      id: -1 * (maxId + 1),
      version: 0,
      text: 'new text',
      date: getToday(),
      endDate: null,
      sortTime: null,
      links: [],
      subcategory: null,
      categories: [category],
      x: null,
      y: null,
      mapImage: null,
    });
    changeProperty(category, 'items', copy);
  };

  const saveItem = async (
    saved: RestorationTimelineItem,
    item: RestorationTimelineItem
  ) => {
    const fields = toEventFields(item);
    const result =
      item.id < 0
        ? await createItem.mutateAsync(fields)
        : await updateItem.mutateAsync({
            ...getChanges(toEventFields(saved), fields),
            id: item.id,
            // From when the edit started
            version: item.version,
          });
    changeItems((items) => items.map((x) => (x.id === item.id ? result : x)));
  };

  return (
    <>
      <div>
        <EditItemsButtons
          items={categoryNames}
          value={category?.id}
          onChange={onChange}
          onAdd={onAdd}
          onSave={() => void onSave()}
          onClear={onClear}
          onDelete={() => void onDelete()}
        >
          {() => (
            <>
              {error && (
                <p role="alert" className="my-2 text-red">
                  {error}
                </p>
              )}
              {category && (
                <>
                  <div className="my-2">
                    <Input
                      include={Label}
                      label="Name"
                      className="my-1"
                      value={category.name}
                      onChange={(value) =>
                        changeProperty(category, 'name', value)
                      }
                    />
                    <Label label="Page" className="my-2">
                      <RemoveField
                        onRemove={onPageRemove}
                        value={!!category?.pageId}
                      >
                        <Dropdown
                          items={pages.map((x) => ({ name: x.url, id: x.id }))}
                          initialValue={category?.pageId}
                          onChange={onPageChange}
                        >
                          No page
                        </Dropdown>
                      </RemoveField>
                    </Label>
                    <Label label="Color" className="my-2">
                      <ColorPicker
                        value={category.color}
                        onChange={(color) =>
                          changeProperty(category, 'color', color)
                        }
                      />
                    </Label>
                    {category.id > 0 && (
                      <Link
                        href={getHistoryUrl('topic', category.id)}
                        target="_blank"
                        className="text-sm underline underline-offset-4"
                      >
                        History
                      </Link>
                    )}
                  </div>
                  {/* An event needs a topic that exists, so save that first */}
                  {category.id > 0 && (
                    <AddRemove
                      custom={true}
                      items={category.items}
                      onAdd={onItemAdd}
                    >
                      {(item, _, AddRemoveItem) => {
                        const props = {
                          component: EditRestorationItem,
                          data: item,
                          onEdit: (edited: RestorationTimelineItem) =>
                            saveItem(item, edited),
                          onDelete: () => onItemDelete(item),
                          categories,
                          category,
                        };
                        return (
                          <DirtyComponent<
                            RestorationTimelineItem,
                            EditableDeleteableComponentProps<RestorationTimelineItem> &
                              EditRestorationItemProps
                          >
                            key={`${item.id}`}
                            {...defaultDirtyProps(item.id < 0)}
                            as={AddRemoveItem}
                            {...props}
                            dataTestId={`dirty-component-${item.id}`}
                          />
                        );
                      }}
                    </AddRemove>
                  )}
                </>
              )}
            </>
          )}
        </EditItemsButtons>
      </div>
    </>
  );
};

type EditRestorationItemProps =
  EditableDeleteableComponentProps<RestorationTimelineItem> & {
    category: TimelineCategory;
    categories: TimelineCategorySchemaBase[];
  };
const EditRestorationItem = ({
  data: propItem,
  onEdit: onSaveProp,
  category,
  categories,
}: EditRestorationItemProps) => {
  const changePropertyItem =
    useChangeProperty<RestorationTimelineItem>(onSaveProp);
  const [show, setShow] = useState(false);

  const onLinkChange = (value: Annotation, i: number) => {
    const links = propItem.links.slice();
    links[i] = value;
    changePropertyItem(propItem, 'links', links);
  };

  const onAddLink = () => {
    const links = propItem.links.slice();
    links.push({ link: 'https://' });
    changePropertyItem(propItem, 'links', links);
  };

  const onDeleteLink = (i: number) => {
    const links = propItem.links.slice();
    links.splice(i, 1);
    changePropertyItem(propItem, 'links', links);
  };

  const dateType = getDateType(propItem.date);
  const setDates = (date: string | null, endDate: string | null) =>
    onSaveProp({ ...propItem, date, endDate });

  const onDateChange = (start: string, end: string) =>
    setDates(
      withDateType(start, dateType),
      dateType === 'EXACT' && end !== start ? end : null
    );

  const onDateRemove = () => setDates(null, null);

  const onDateTypeChange = (type: TimelineDateType) => {
    if (!propItem.date) return;
    setDates(
      withDateType(propItem.date, type),
      type === 'EXACT' ? propItem.endDate : null
    );
  };

  // The calendar needs a day, also when only the month or year is known
  const startDay = propItem.date && withDateType(propItem.date, 'EXACT');

  const onEditLocationClick = () => {
    setShow(true);
  };

  const pos: Position | undefined =
    propItem.x != null && propItem.y != null
      ? { x: propItem.x, y: propItem.y }
      : undefined;

  const onLocationEdit = (value: EditLocationValue) => {
    if (value.pos && value.pos !== pos) {
      let newItem = changePropertyItem(propItem, 'x', value.pos.x);
      newItem = changePropertyItem(newItem, 'y', value.pos.y);
      changePropertyItem(newItem, 'mapImage', value.mapImage);
    } else {
      changePropertyItem(propItem, 'mapImage', value.mapImage);
    }
    setShow(false);
  };

  const onLocationRemove = () => {
    let newItem = changePropertyItem(propItem, 'x', null);
    newItem = changePropertyItem(newItem, 'y', null);
    changePropertyItem(newItem, 'mapImage', null);
  };

  const onAddCategory = () => {
    const copy = propItem.categories.slice();

    if (!availableCategories[0]) return;

    copy.push(availableCategories[0]);
    changePropertyItem(propItem, 'categories', copy);
  };

  const onDeleteCategory = (i: number) => {
    const categories = propItem.categories.slice();
    categories.splice(i, 1);
    changePropertyItem(propItem, 'categories', categories);
  };

  const onChangeCategory = (
    categoryItem: DropdownItem<number>,
    index: number
  ) => {
    const copy = propItem.categories.slice();

    const category = availableCategories.find((c) => c.id === categoryItem.id);
    if (!category) return;
    copy[index] = category;

    changePropertyItem(propItem, 'categories', copy);
  };

  const availableCategories = categories.filter(
    (category) => !propItem.categories.find((c) => c.id === category.id)
  );
  const categoryNames = availableCategories.map((category) => ({
    name: category.name,
    id: category.id,
  }));

  const mapImage = maps.find((m) => m.name === propItem.mapImage);

  return (
    <>
      <Panel className="my-1" role="editable-timeline-item">
        <Input
          include={Label}
          label="Text"
          type="textarea"
          value={propItem.text}
          inputClass="w-full"
          onChange={(value) => changePropertyItem(propItem, 'text', value)}
        />
        <Label label="Date" className="my-1 mr-1 inline-block">
          <RemoveField onRemove={onDateRemove} value={!!propItem.date}>
            <DateRangePicker
              start={startDay}
              end={propItem.endDate ?? startDay}
              onChange={onDateChange}
            />
          </RemoveField>
        </Label>
        {propItem.date && (
          <Label label="Date Type" className="my-1">
            <Dropdown
              items={Object.values(TimelineDateType).map((type) => ({
                name: type,
                id: type,
              }))}
              initialValue={dateType}
              onChange={(value) => onDateTypeChange(value.id)}
            />
          </Label>
        )}
        <Input
          include={Label}
          label="Subcategory"
          className="my-1"
          value={propItem.subcategory || ''}
          inputClass="w-full"
          onChange={(value) =>
            changePropertyItem(propItem, 'subcategory', value || null)
          }
        />
        <Label label="Links" className="my-1">
          <AnnotationList
            links={propItem.links}
            onAdd={onAddLink}
            onReorder={(links) => changePropertyItem(propItem, 'links', links)}
            onDelete={onDeleteLink}
            onChange={onLinkChange}
            id={`links-${propItem.id}`}
          />
        </Label>
        <Label label="Categories" className="my-1">
          <AddRemove
            items={propItem.categories}
            onAdd={onAddCategory}
            onDelete={onDeleteCategory}
            custom
          >
            {(category, i, Wrapper) => (
              <Wrapper
                key={`${category.id}-${i}`}
                onDelete={() => onDeleteCategory(i)}
              >
                <Dropdown
                  items={[
                    { name: category.name, id: category.id },
                    ...categoryNames,
                  ]}
                  initialValue={category.id}
                  onChange={(value) => onChangeCategory(value, i)}
                />
              </Wrapper>
            )}
          </AddRemove>
        </Label>
        <Label label="Location">
          <div className="flex gap-2">
            <RemoveField
              value={!!propItem.x || !!propItem.y}
              onRemove={onLocationRemove}
            >
              <>
                {propItem.x != null && <span>x: {propItem.x}</span>}
                {propItem.y != null && <span>y: {propItem.y}</span>}
              </>
            </RemoveField>
            <Button
              onClick={onEditLocationClick}
              mode={pos ? 'primary' : 'secondary'}
            >
              Edit
            </Button>
          </div>
          {mapImage ? (
            <Image
              src={mapImage.image}
              alt={mapImage.name}
              width={100}
              height={100}
            />
          ) : null}
        </Label>
        {propItem.id > 0 && (
          <Link
            href={getHistoryUrl('event', propItem.id)}
            target="_blank"
            className="text-sm underline underline-offset-4"
          >
            History
          </Link>
        )}
      </Panel>
      <Modal isOpen={show} header="" buttons={[]} size="lg">
        <EditLocationMap
          key={propItem.id}
          value={{ pos, mapImage: propItem.mapImage || '' }}
          onChange={onLocationEdit}
          background={category.color}
          onClose={() => setShow(false)}
        />
      </Modal>
    </>
  );
};

interface EditLocationValue {
  pos: Position | undefined;
  mapImage: string;
}

interface EditLocationMapProps {
  value: EditLocationValue;
  onChange: (value: EditLocationValue) => void;
  onClose: () => void;
  background: HexColor;
}
const EditLocationMap: React.FunctionComponent<EditLocationMapProps> = ({
  onChange,
  value,
  background,
  onClose,
}) => {
  const [mapImage, setMapImage] = useState<MapImage | undefined>(
    maps.find((m) => m.name === value.mapImage) ?? maps[0]
  );
  const [pos, setPos] = useState<Position | undefined>(value.pos);
  const onImageClick: React.MouseEventHandler<HTMLImageElement> = (e) => {
    const target = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - target.left;
    const y = e.clientY - target.top;

    setPos({ x: x / target.width, y: y / target.height });
  };

  return (
    <>
      {maps.length > 1 ? (
        <Label label="Map">
          <MapSelector
            value={mapImage?.name ?? ''}
            onChange={(value) => {
              setMapImage(value);
            }}
          />
        </Label>
      ) : null}
      <Label label="Location">
        <div className="relative" onClick={onImageClick}>
          {pos ? (
            <div
              className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full"
              style={{
                left: `${pos.x * 100}%`,
                top: `${pos.y * 100}%`,
                backgroundColor: background,
              }}
            />
          ) : null}
          {mapImage ? (
            <Image
              src={mapImage.image}
              alt={mapImage.name}
              fill
              style={{ position: undefined }}
            />
          ) : null}
        </div>
      </Label>
      <div className="flex items-center justify-end">
        <Button mode="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={() => onChange({ pos, mapImage: value.mapImage })}>
          Save
        </Button>
      </div>
    </>
  );
};
