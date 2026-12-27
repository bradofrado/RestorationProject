import { type SuggestedFields } from '~/utils/types/suggestions';

/** An event as it is typed, where an empty text means that it has no value */
export interface EventValues {
  text: string;
  date: string;
  endDate: string;
  subcategory: string;
  topicIds: number[];
  links: { link: string; note: string; quote: string }[];
}

export const EMPTY_LINK = { link: '', note: '', quote: '' };

export const EMPTY_VALUES: EventValues = {
  text: '',
  date: '',
  endDate: '',
  subcategory: '',
  topicIds: [],
  links: [EMPTY_LINK],
};

export const toValues = ({
  text,
  date,
  endDate,
  subcategory,
  topicIds,
  links,
}: SuggestedFields): EventValues => ({
  text,
  date: date ?? '',
  endDate: endDate ?? '',
  subcategory: subcategory ?? '',
  topicIds,
  links: links.map(({ link, note }) => ({ link, note: note ?? '', quote: '' })),
});

/** Leaves out the links that were not filled in */
export const readLinks = (links: EventValues['links']) =>
  links
    .map(({ link, note, quote }) => ({
      link: link.trim(),
      note: note.trim() || undefined,
      quote: quote.trim() || undefined,
    }))
    .filter(({ link }) => link);

export const toFields = ({
  text,
  date,
  endDate,
  subcategory,
  topicIds,
  links,
}: EventValues): SuggestedFields => ({
  text: text.trim(),
  date: date.trim() || null,
  endDate: endDate.trim() || null,
  subcategory: subcategory.trim() || null,
  topicIds,
  links: readLinks(links).map(({ link, note }) => ({ link, note })),
});
