'use client';

import { Tab, TabGroup, TabList, TabPanel, TabPanels } from '@headlessui/react';
import { useSearchParams } from 'next/navigation';
import { type ReactNode } from 'react';
import { CONTRIBUTE_URL } from '~/utils/types/contribute';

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
