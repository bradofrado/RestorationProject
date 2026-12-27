'use client';

import { Tab, TabGroup, TabList, TabPanel, TabPanels } from '@headlessui/react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { type ReactNode } from 'react';
import { CONTRIBUTE_URL } from '~/utils/types/contribute';
import { SUGGEST_URL } from '~/utils/types/suggestions';

const linkClass =
  'font-semibold text-red underline underline-offset-4 hover:text-red-dark';

const Steps = ({ children }: { children: ReactNode }) => (
  <ol className="list-decimal space-y-3 pl-6 text-[17px] leading-[1.6] marker:font-semibold">
    {children}
  </ol>
);

const ClaudeSteps = () => (
  <>
    <p className="mb-5 leading-[1.6]">
      Works on every plan. The free plan allows one custom connector.
    </p>
    <Steps>
      <li>
        Open{' '}
        <a href="https://claude.ai/customize/connectors" className={linkClass}>
          claude.ai/customize/connectors
        </a>
        .
      </li>
      <li>
        Select <b>Add</b>, then <b>Add custom connector</b>.
      </li>
      <li>
        Paste the address above and select <b>Continue</b>. If it asks how to
        sign in, choose <b>OAuth</b>. Then select <b>Add</b>, and sign in to
        this site when asked.
      </li>
      <li>
        In a chat, open the <b>+</b> menu, choose <b>Connectors</b> and turn it
        on.
      </li>
    </Steps>
    <p className="mt-5 leading-[1.6]">
      On Team and Enterprise plans, an owner adds it first. Then each person
      opens the same page and selects <b>Connect</b>.
    </p>
  </>
);

const ChatGptSteps = () => (
  <>
    <div
      role="note"
      className="mb-5 border-l-4 border-red bg-tint px-4 py-3 leading-[1.6]"
    >
      This needs a ChatGPT Business, Enterprise or Edu plan, and your workspace
      may only let an admin or owner add it. On any other plan, use Claude or
      the{' '}
      <Link href={SUGGEST_URL} className={linkClass}>
        Suggest an event
      </Link>{' '}
      form on this website.
    </div>
    <p className="mb-5 leading-[1.6]">
      Works in ChatGPT on the web, not in the mobile app.
    </p>
    <Steps>
      <li>
        Open{' '}
        <a href="https://chatgpt.com/plugins" className={linkClass}>
          chatgpt.com/plugins
        </a>
        .
      </li>
      <li>
        Select the plus button, then <b>Add custom MCP server</b>.
      </li>
      <li>
        Enter a name and the address above, and choose <b>OAuth</b>.
      </li>
      <li>
        Read the warning, confirm it, and select <b>Create as a plugin</b>.
      </li>
      <li>
        Install the plugin and sign in to this site when asked. Then start a new
        chat, type <b>@</b> and select it.
      </li>
    </Steps>
  </>
);

/** The first one shows unless the address asks for another */
const APPS = [
  { id: 'claude', name: 'Claude', Steps: ClaudeSteps },
  { id: 'chatgpt', name: 'ChatGPT', Steps: ChatGptSteps },
];

/** How to connect each app. The address keeps the tab, so it can be shared. */
export const AppTabs = () => {
  const app = useSearchParams()?.get('app');
  const selected = Math.max(
    APPS.findIndex(({ id }) => id === app),
    0
  );

  return (
    <TabGroup
      selectedIndex={selected}
      onChange={(index) =>
        window.history.replaceState(
          null,
          '',
          `${CONTRIBUTE_URL}?app=${APPS[index]?.id ?? ''}`
        )
      }
    >
      <TabList
        aria-label="Choose an app"
        className="flex gap-2 border-b border-rule"
      >
        {APPS.map(({ id, name }) => (
          <Tab
            key={id}
            className="-mb-px min-h-[48px] flex-1 border-b-[3px] border-transparent px-6 text-[17px] font-semibold text-grey hover:text-ink focus-visible:outline-ink data-[selected]:border-red data-[selected]:text-ink sm:flex-none"
          >
            {name}
          </Tab>
        ))}
      </TabList>
      <TabPanels>
        {APPS.map(({ id, Steps }) => (
          <TabPanel key={id} className="pt-6">
            <Steps />
          </TabPanel>
        ))}
      </TabPanels>
    </TabGroup>
  );
};
