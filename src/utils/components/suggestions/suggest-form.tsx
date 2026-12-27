'use client';

import Link from 'next/link';
import { useState } from 'react';
import { api } from '~/utils/api';
import { SUGGESTIONS_URL } from '~/utils/types/suggestions';
import Button from '../base/buttons/button';
import { describeEditError } from '../edit/describe-edit-error';
import { EventFormFields, inputClass } from './event-form-fields';
import { EMPTY_VALUES, readLinks, toFields } from './event-values';

/** Sends a new event to the admins, who decide whether readers see it */
export const SuggestForm = () => {
  const [values, setValues] = useState(EMPTY_VALUES);
  const [reason, setReason] = useState('');
  const [needsTopic, setNeedsTopic] = useState(false);
  const suggest = api.suggestions.suggestEvent.useMutation();

  if (suggest.isSuccess) {
    return (
      <>
        <h1 className="font-serif text-3xl">Thank you</h1>
        <p role="status" className="my-4">
          Your suggestion was sent. Readers see it once an admin approves it.
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <Link href={SUGGESTIONS_URL} className="underline underline-offset-4">
            My suggestions
          </Link>
          <Button
            mode="secondary"
            onClick={() => {
              setValues(EMPTY_VALUES);
              setReason('');
              suggest.reset();
            }}
          >
            Suggest another event
          </Button>
        </div>
      </>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setNeedsTopic(!values.topicIds.length);
        if (!values.topicIds.length) return;
        suggest.mutate({
          ...toFields(values),
          links: readLinks(values.links),
          reason: reason.trim() || undefined,
        });
      }}
    >
      <h1 className="font-serif text-3xl">Suggest an event</h1>
      <p className="my-4">
        Describe what a source says in one or two neutral sentences. An admin
        checks every suggestion before readers can see it.
      </p>
      <EventFormFields values={values} onChange={setValues} hasQuotes />
      <label className="mt-5 block text-sm font-medium">
        Anything the reviewer should know
        <textarea
          rows={2}
          maxLength={500}
          className={inputClass}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      {needsTopic && !values.topicIds.length && (
        <p role="alert" className="mt-4 text-red">
          Choose at least one topic.
        </p>
      )}
      {suggest.error && (
        <p role="alert" className="mt-4 text-red">
          {describeEditError(suggest.error)}
        </p>
      )}
      <Button type="submit" className="mt-5" disabled={suggest.isLoading}>
        Send for review
      </Button>
    </form>
  );
};
