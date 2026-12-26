import { type FormEvent, type ReactNode, useId, useState } from 'react';
import {
  type EssayDetails,
  essayDetailsSchema,
} from '~/utils/essay-document/details';
import Button from '../base/buttons/button';
import { describeError } from './describe-error';

interface DetailsFormProps {
  initial: EssayDetails;
  label: string;
  /** Shown next to the button */
  note?: ReactNode;
  onSubmit: (details: EssayDetails) => Promise<void>;
}

const inputClass =
  'mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm font-normal text-gray-900';

export const DetailsForm = ({
  initial,
  label,
  note,
  onSubmit,
}: DetailsFormProps) => {
  const [details, setDetails] = useState(initial);
  const [error, setError] = useState<string>();
  const [isSaving, setIsSaving] = useState(false);
  const urlHintId = useId();

  const change = (change: Partial<EssayDetails>) => {
    setDetails((details) => ({ ...details, ...change }));
    setError(undefined);
  };

  const onSave = async (e: FormEvent) => {
    e.preventDefault();
    const result = essayDetailsSchema.safeParse(details);
    if (!result.success) {
      setError(result.error.issues[0]?.message);
      return;
    }
    setIsSaving(true);
    setError(undefined);
    try {
      await onSubmit(result.data);
      setDetails(result.data);
    } catch (error) {
      setError(`Could not save. ${describeError(error)}.`);
    }
    setIsSaving(false);
  };

  return (
    <form
      onSubmit={(e) => void onSave(e)}
      className="flex flex-col gap-3 text-sm font-medium"
    >
      <label>
        Title
        <input
          className={inputClass}
          value={details.title}
          onChange={(e) => change({ title: e.target.value })}
        />
      </label>
      <label>
        Description
        <textarea
          className={inputClass}
          rows={3}
          value={details.description}
          onChange={(e) => change({ description: e.target.value })}
        />
      </label>
      <label>
        Address
        <input
          className={inputClass}
          value={details.url}
          onChange={(e) => change({ url: e.target.value })}
          placeholder="book-of-mormon-translation"
          aria-describedby={urlHintId}
        />
      </label>
      <p id={urlHintId} className="font-normal text-grey">
        The last part of the link: /essays/{details.url.trim() || '…'}
        {initial.url &&
          details.url.trim() !== initial.url &&
          '. Links to the old address will stop working.'}
      </p>
      {error && (
        <p role="alert" className="font-normal text-red">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={isSaving}>
          {label}
        </Button>
        {note && <span className="font-normal text-grey">{note}</span>}
      </div>
    </form>
  );
};
