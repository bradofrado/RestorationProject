import { isDeepStrictEqual } from 'node:util';
import { toEventDate } from '~/utils/event-date';
import {
  SUGGESTED_FIELDS,
  type SuggestedField,
} from '~/utils/types/suggestions';
import { type EventFields } from '~/utils/types/timeline';
import { type CopyOf } from './change-copies';
import { parseLinks } from './dao/categoriesDAO';

type EventCopy = CopyOf<'event'>;

/** What each field is called, and where the copies of an event keep it */
export const FIELDS: Record<
  SuggestedField,
  { label: string; stored: (keyof EventCopy)[] }
> = {
  text: { label: 'Text', stored: ['text'] },
  date: { label: 'Date', stored: ['date', 'type'] },
  endDate: { label: 'End date', stored: ['endDate'] },
  subcategory: { label: 'Subcategory', stored: ['subcategory'] },
  topicIds: { label: 'Topics', stored: ['topicIds'] },
  links: { label: 'Links', stored: ['links'] },
};

const isDifferent = (field: SuggestedField, a: EventCopy, b: EventCopy) =>
  FIELDS[field].stored.some((x) => !isDeepStrictEqual(a[x], b[x]));

/**
 * The fields that a suggestion changes. One is a conflict when it has another
 * value now than when the suggestion was sent, and not the suggested one.
 */
export const getSuggestedFields = (
  before: EventCopy,
  after: EventCopy,
  current: EventCopy
) =>
  SUGGESTED_FIELDS.filter((field) => isDifferent(field, before, after)).map(
    (field) => ({
      field,
      isConflict:
        isDifferent(field, current, before) &&
        isDifferent(field, current, after),
    })
  );

/** Reads a copy the way that people send events */
export const toEventFields = ({
  date,
  endDate,
  type,
  links,
  isDeleted: _isDeleted,
  v: _v,
  ...fields
}: EventCopy): EventFields => ({
  ...fields,
  date: date && toEventDate(new Date(date), type),
  endDate: endDate && toEventDate(new Date(endDate)),
  links: parseLinks(links),
});
