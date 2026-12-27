'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useId, useState } from 'react';
import { api } from '~/utils/api';
import { CONTRIBUTE_URL } from '~/utils/types/contribute';
import { SUGGESTIONS_URL } from '~/utils/types/suggestions';
import Button from '../base/buttons/button';
import { describeEditError } from '../edit/describe-edit-error';
import {
  EventFormFields,
  Hint,
  inputClass,
  REVIEWERS_ONLY,
} from './event-form-fields';
import { EMPTY_VALUES, readLinks, toFields } from './event-values';

// The titles of the sources are large, so the form does not wait for them
const EventPreview = dynamic(() =>
  import('./event-preview').then((x) => x.EventPreview)
);

/** Sends a new event to the admins, who decide whether readers see it */
export const SuggestForm = () => {
  const [values, setValues] = useState(EMPTY_VALUES);
  const [reason, setReason] = useState('');
  const [needsTopic, setNeedsTopic] = useState(false);
  const reasonHintId = useId();
  const previewId = useId();
  const suggest = api.suggestions.suggestEvent.useMutation();

  if (suggest.isSuccess) {
    return (
      <div className="mx-auto max-w-3xl">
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
      </div>
    );
  }

  return (
    // The row of the button takes what is left when the preview is the longest
    <form
      className="grid gap-x-12 gap-y-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:grid-rows-[auto_1fr]"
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
      <div>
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
            aria-describedby={reasonHintId}
            className={inputClass}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <Hint id={reasonHintId} className="mt-1">
          {REVIEWERS_ONLY}
        </Hint>
      </div>
      {/* Not a live region, which would be read out on every key press */}
      <section aria-labelledby={previewId} className="lg:row-span-2">
        <div className="lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto">
          <h2 id={previewId} className="mb-3 text-sm font-medium">
            How it will look on the timeline
          </h2>
          <EventPreview values={values} />
          <p className="border-t border-rule pt-3 text-sm">
            {/* In a new tab, so that nothing that was typed is lost */}
            <Link
              href={CONTRIBUTE_URL}
              target="_blank"
              className="underline underline-offset-4"
            >
              Would you rather contribute with AI?
              <span className="sr-only"> (opens in a new tab)</span>
            </Link>
          </p>
        </div>
      </section>
      <div>
        {needsTopic && !values.topicIds.length && (
          <p role="alert" className="mb-4 text-red">
            Choose at least one topic.
          </p>
        )}
        {suggest.error && (
          <p role="alert" className="mb-4 text-red">
            {describeEditError(suggest.error)}
          </p>
        )}
        <Button type="submit" disabled={suggest.isLoading}>
          Send for review
        </Button>
      </div>
    </form>
  );
};
