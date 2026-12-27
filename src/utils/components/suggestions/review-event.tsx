import Link from 'next/link';
import { type RouterInputs, type RouterOutputs } from '~/utils/api';
import { isWebLink } from '~/utils/essay-document/schema';
import { formatEventDate } from '~/utils/event-date';
import { getHistoryUrl } from '~/utils/types/history';
import Button from '../base/buttons/button';
import { EventFormFields } from './event-form-fields';
import { type EventValues, toValues } from './event-values';

export type SuggestedEvent =
  RouterOutputs['suggestions']['getPending']['suggestions'][number]['events'][number];
type Decision = RouterInputs['suggestions']['approve']['events'][number];

/** What the admin did with one event so far */
export interface Draft {
  isChosen: boolean;
  /** Only when the admin edits it */
  values?: EventValues;
  choices: NonNullable<Decision['choices']>;
  /** The event when the admin started to edit or choose */
  seen?: Pick<SuggestedEvent, 'version' | 'result'>;
}

const KINDS = {
  create: 'New event',
  update: 'Changes to an event',
  delete: 'Deletes an event',
};

interface ReviewEventProps {
  event: SuggestedEvent;
  /** When there are several */
  number?: number;
  draft: Draft;
  onChange: (draft: Draft) => void;
}

/** One suggested event, with what an admin needs to check it */
export const ReviewEvent = ({
  event,
  number,
  draft,
  onChange,
}: ReviewEventProps) => {
  const { kind, eventId, title, isGone, links, duplicates, result } = event;
  const { values, isChosen } = draft;
  return (
    <article className="mt-3 rounded-md border border-rule p-3 text-sm">
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="font-medium">
          {number ? (
            <label className="flex items-baseline gap-2">
              <input
                type="checkbox"
                disabled={isGone}
                checked={isChosen}
                onChange={(e) =>
                  onChange({ ...draft, isChosen: e.target.checked })
                }
              />
              Event {number}: {KINDS[kind].toLowerCase()}
            </label>
          ) : (
            KINDS[kind]
          )}
        </h3>
        {eventId !== null && (
          <Link
            href={getHistoryUrl('event', eventId)}
            className="shrink-0 underline underline-offset-4"
          >
            Its history
          </Link>
        )}
      </div>
      {kind === 'update' && <p className="mt-1 break-words">{title}</p>}
      {isGone && (
        <p className="mt-2 font-medium text-red">
          This event was deleted since. Reject the suggestion, or bring the
          event back first.
        </p>
      )}
      <Rows event={event} draft={draft} onChange={onChange} />
      {links.length > 0 && (
        <>
          <h4 className="mt-3 font-medium">Sources</h4>
          <ul className="space-y-2">
            {links.map(({ link, note, quotes, isNew, isNewSite }, i) => (
              <li key={i}>
                <SourceLink link={link} />
                {note && <span className="break-words"> ({note})</span>}
                {isNewSite && (
                  <p className="font-medium text-red">
                    No event links to this website yet.
                  </p>
                )}
                {quotes.map((quote, i) => (
                  <blockquote
                    key={i}
                    className="mt-1 whitespace-pre-wrap break-words border-l-2 border-rule pl-3"
                  >
                    {quote}
                  </blockquote>
                ))}
                {isNew && !quotes.length && (
                  <p className="text-grey">No passage was given.</p>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {duplicates.length > 0 && (
        <>
          <h4 className="mt-3 font-medium">Possible duplicates</h4>
          <ul className="ml-5 list-disc">
            {duplicates.map((other) => (
              <li key={other.id} className="break-words">
                {describeDate(other.date)}: {other.text}{' '}
                <span className="text-grey">
                  ({other.because.join(', ')}
                  {other.isSuggestion && ', also waiting for review'}
                  {other.isSaidDifferent &&
                    ', the contributor says it is a different event'}
                  )
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {kind !== 'delete' && isChosen && (
        <div className="mt-3">
          <Button
            type="button"
            mode="secondary"
            onClick={() =>
              onChange({
                ...draft,
                values: values ? undefined : toValues(result),
              })
            }
          >
            {values ? 'Discard my edits' : 'Edit'}
          </Button>
          {values && (
            <div className="mt-3">
              <EventFormFields
                values={values}
                onChange={(values) => onChange({ ...draft, values })}
              />
            </div>
          )}
        </div>
      )}
    </article>
  );
};

const Rows = ({
  event: { id, kind, rows },
  draft,
  onChange,
}: Pick<ReviewEventProps, 'event' | 'draft' | 'onChange'>) => (
  <table className="mt-2 w-full table-fixed border-collapse text-left">
    <thead className={kind === 'update' ? 'text-grey' : 'sr-only'}>
      <tr>
        <th className="w-24 py-1 font-normal">
          <span className="sr-only">Field</span>
        </th>
        {kind !== 'create' && <th className="py-1 pr-3 font-normal">Before</th>}
        {kind !== 'delete' && <th className="py-1 font-normal">Suggested</th>}
      </tr>
    </thead>
    <tbody>
      {rows.map(({ field, label, before, now, after, isConflict }) => (
        <tr key={label} className="border-t border-rule align-top">
          <th scope="row" className="py-1 pr-2 font-normal text-grey">
            {label}
          </th>
          {kind !== 'create' && <Value text={before} />}
          {kind !== 'delete' && (
            <Value text={after}>
              {isConflict && field && (
                <fieldset className="mt-2 rounded-md border border-red p-2">
                  <legend className="px-1 font-medium">
                    {label} changed since
                  </legend>
                  <p className="whitespace-pre-wrap break-words">
                    Now: {now ?? 'None'}
                  </p>
                  {(['current', 'suggested'] as const).map((choice) => (
                    <label key={choice} className="flex items-center gap-2">
                      <input
                        type="radio"
                        name={`${id}-${field}`}
                        checked={draft.choices[field] === choice}
                        onChange={() =>
                          onChange({
                            ...draft,
                            choices: { ...draft.choices, [field]: choice },
                          })
                        }
                      />
                      {choice === 'current'
                        ? 'Keep what it is now'
                        : 'Use the suggestion'}
                    </label>
                  ))}
                </fieldset>
              )}
            </Value>
          )}
        </tr>
      ))}
    </tbody>
  </table>
);

const Value = ({
  text,
  children,
}: React.PropsWithChildren<{ text: string | null }>) => (
  <td className="py-1 pr-3">
    <div className="whitespace-pre-wrap break-words">
      {text ?? <span className="text-grey">None</span>}
    </div>
    {children}
  </td>
);

/** Strangers send these, so the full address is shown before anyone opens it */
const SourceLink = ({ link }: { link: string }) =>
  isWebLink(link) ? (
    <a
      href={link}
      target="_blank"
      rel="noopener noreferrer nofollow"
      className="break-all underline underline-offset-4"
    >
      {link}
    </a>
  ) : (
    <span className="break-all">{link}</span>
  );

const describeDate = (date: string | null) =>
  date ? formatEventDate(date) : 'No date';
