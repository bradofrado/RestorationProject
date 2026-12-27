import { type Metadata, type NextPage } from 'next';
import Link from 'next/link';
import { AppTabs } from '~/utils/components/contribute/app-tabs';
import { CopyAddress } from '~/utils/components/contribute/copy-address';
import { Band, PageTitle } from '~/utils/components/public/band';
import {
  MAX_OPEN_SUGGESTIONS,
  SUGGESTIONS_URL,
} from '~/utils/types/suggestions';

export const metadata: Metadata = {
  title: 'How to contribute',
  description: 'Add a source to the timeline from Claude or ChatGPT.',
};

const heading = 'font-serif text-3xl leading-[1.15]';

const ContributePage: NextPage = () => (
  <>
    <Band className="bg-ink py-14 text-white">
      <PageTitle>Help build the timeline</PageTitle>
      <p className="mt-5 max-w-2xl text-lg leading-[1.55] text-band-muted">
        Know a source we are missing? Connect Claude or ChatGPT to this site,
        and ask it to suggest an event.
      </p>
    </Band>
    <Band className="py-14">
      <div className="max-w-3xl">
        <section>
          <h2 className={`${heading} mb-5`}>Connect your app</h2>
          <p className="mb-3 leading-[1.6]">Both apps ask for this address:</p>
          <CopyAddress />
          <div className="mt-6">
            <AppTabs />
          </div>
        </section>
        <section className="mt-14">
          <h2 className={`${heading} mb-5`}>Then ask for what you want</h2>
          <p className="mb-3 leading-[1.6]">
            Give it a link to the source. For example:
          </p>
          <blockquote className="break-words border-l-4 border-rule bg-tint px-5 py-4 text-[17px] leading-[1.6]">
            Add this journal entry to the timeline:{' '}
            https://www.josephsmithpapers.org/paper-summary/journal-1832-1834/3
          </blockquote>
        </section>
      </div>
    </Band>
    <Band className="bg-tint py-14">
      <div className="max-w-3xl">
        <h2 className={`${heading} mb-5`}>What contributing looks like</h2>
        <ol className="list-decimal space-y-3 pl-6 text-[17px] leading-[1.6] marker:font-semibold">
          <li>Create an account or sign in when Claude or ChatGPT asks.</li>
          <li>
            Suggest an event, or a change to one. Every new event needs a link
            to its source and the exact passage that supports it.
          </li>
          <li>
            An admin reviews it. Nothing appears on the timeline until it is
            approved, and the admin may edit it first.
          </li>
          <li>
            See the result and any note on{' '}
            <Link
              href={SUGGESTIONS_URL}
              className="font-semibold text-red underline underline-offset-4 hover:text-red-dark"
            >
              My suggestions
            </Link>
            , or ask Claude or ChatGPT.
          </li>
        </ol>
        <p className="mt-6 leading-[1.6]">
          Each person can have {MAX_OPEN_SUGGESTIONS} suggestions waiting at a
          time. Essays are by invitation.
        </p>
        <p className="mt-3 leading-[1.6]">
          When something does not work, Claude or ChatGPT may send a note about
          it to the site&apos;s team, and you can ask it not to.
        </p>
      </div>
    </Band>
  </>
);

export default ContributePage;
