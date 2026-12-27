import { useId } from 'react';
import { useGetCategories } from '~/utils/services/TimelineService';
import Button from '../base/buttons/button';
import { EMPTY_LINK, type EventValues } from './event-values';

export const inputClass =
  'mt-1 block w-full rounded-md border border-gray-300 px-3 py-1.5 font-normal';
const DATE_PATTERN = '\\d{4}(-\\d{2}){0,2}';
export const REVIEWERS_ONLY = 'Only reviewers see it.';
const DATE_HINT = 'Write a date such as 1830-04-06, 1830-04 or 1830';

interface EventFormFieldsProps {
  values: EventValues;
  onChange: (values: EventValues) => void;
  /** Asks for the passage that each link is about */
  hasQuotes?: boolean;
}

/** Everything about an event that a suggestion can hold */
export const EventFormFields = ({
  values,
  onChange,
  hasQuotes = false,
}: EventFormFieldsProps) => {
  const topics = useGetCategories();
  const subcategoriesId = useId();
  const hintId = useId();
  const change = (changed: Partial<EventValues>) =>
    onChange({ ...values, ...changed });
  const changeLink = (
    index: number,
    changed: Partial<EventValues['links'][number]>
  ) =>
    change({
      links: values.links.map((x, i) =>
        i === index ? { ...x, ...changed } : x
      ),
    });

  const subcategories = new Set(
    (topics.data ?? [])
      .filter(({ id }) => values.topicIds.includes(id))
      .flatMap(({ items }) => items.map(({ subcategory }) => subcategory ?? ''))
      .filter(Boolean)
  );

  return (
    <div className="space-y-5 text-sm font-medium">
      <label className="block">
        What happened
        <textarea
          required
          rows={3}
          maxLength={5000}
          className={inputClass}
          value={values.text}
          onChange={(e) => change({ text: e.target.value })}
        />
      </label>
      <div className="flex flex-wrap gap-4">
        <label className="block">
          Date
          <input
            className={inputClass}
            placeholder="1830-04-06"
            aria-describedby={`${hintId}-date`}
            pattern={DATE_PATTERN}
            title={DATE_HINT}
            value={values.date}
            onChange={(e) => change({ date: e.target.value })}
          />
        </label>
        <label className="block">
          End date, if it took several days
          <input
            className={inputClass}
            placeholder="1830-04-09"
            pattern={DATE_PATTERN}
            title={DATE_HINT}
            value={values.endDate}
            onChange={(e) => change({ endDate: e.target.value })}
          />
        </label>
        <Hint id={`${hintId}-date`} className="w-full">
          Write 1830-04 or 1830 when the day is not known. Leave it empty when
          not even the year is. Events without a date do not appear on the
          timeline.
        </Hint>
      </div>
      <fieldset>
        <legend>Topics</legend>
        {topics.error ? (
          <p role="alert" className="font-normal">
            Could not load the topics. Reload to try again.
          </p>
        ) : (
          <div className="mt-1 flex flex-wrap gap-x-5 gap-y-2 font-normal">
            {(topics.data ?? []).map(({ id, name }) => (
              <label key={id} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={values.topicIds.includes(id)}
                  onChange={(e) =>
                    change({
                      topicIds: e.target.checked
                        ? [...values.topicIds, id]
                        : values.topicIds.filter((x) => x !== id),
                    })
                  }
                />
                {name}
              </label>
            ))}
          </div>
        )}
      </fieldset>
      <div>
        <label className="block">
          Subcategory, if there is one that fits
          <input
            className={inputClass}
            list={subcategoriesId}
            aria-describedby={`${hintId}-subcategory`}
            maxLength={200}
            value={values.subcategory}
            onChange={(e) => change({ subcategory: e.target.value })}
          />
          <datalist id={subcategoriesId}>
            {Array.from(subcategories, (name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </label>
        <Hint id={`${hintId}-subcategory`} className="mt-1">
          Groups events under a heading in essays.
        </Hint>
      </div>
      {values.links.map(({ link, note, quote }, i) => (
        <fieldset
          key={i}
          className="space-y-3 rounded-md border border-rule p-3"
        >
          <legend className="px-1">Source {i + 1}</legend>
          <label className="block">
            Link
            <input
              type="url"
              required
              maxLength={2000}
              pattern="https?://.+"
              title="Write an address that starts with https:// or http://"
              className={inputClass}
              value={link}
              onChange={(e) => changeLink(i, { link: e.target.value })}
            />
          </label>
          <label className="block">
            Note for readers, such as a title or page
            <input
              maxLength={5000}
              className={inputClass}
              value={note}
              onChange={(e) => changeLink(i, { note: e.target.value })}
            />
          </label>
          {hasQuotes && (
            <div>
              <label className="block">
                The passage that supports it, copied from the source
                <textarea
                  rows={2}
                  maxLength={5000}
                  aria-describedby={`${hintId}-quote-${i}`}
                  className={inputClass}
                  value={quote}
                  onChange={(e) => changeLink(i, { quote: e.target.value })}
                />
              </label>
              <Hint id={`${hintId}-quote-${i}`} className="mt-1">
                {REVIEWERS_ONLY}
              </Hint>
            </div>
          )}
          {values.links.length > 1 && (
            <Button
              type="button"
              mode="secondary"
              onClick={() =>
                change({ links: values.links.filter((_, x) => x !== i) })
              }
            >
              Remove source {i + 1}
            </Button>
          )}
        </fieldset>
      ))}
      <Button
        type="button"
        mode="secondary"
        onClick={() => change({ links: [...values.links, EMPTY_LINK] })}
      >
        Add a source
      </Button>
    </div>
  );
};

interface HintProps {
  /** For the `aria-describedby` of the input */
  id: string;
  className?: string;
  children: React.ReactNode;
}

/** Says what an input is for. Outside its label, which would become too long. */
export const Hint = ({ id, className = '', children }: HintProps) => (
  <p id={id} className={`text-sm font-normal text-grey ${className}`}>
    {children}
  </p>
);
