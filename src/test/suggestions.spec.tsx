import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReviewView } from '~/utils/components/suggestions/review-view';
import { SuggestForm } from '~/utils/components/suggestions/suggest-form';
import {
  EventLayout,
  EventSource,
} from '~/utils/components/Timeline/event-layout';
import { getEvents } from '~/utils/get-events';
import { createCategory, createItem } from './fixtures';

const mockApprove = jest.fn();
const mockReject = jest.fn();
const mockSuggest = jest.fn();
let mockSuggestions: object[] = [];

jest.mock('src/utils/api', () => {
  // Jest runs this before the mocks above exist
  const mutation = (getMutate: () => jest.Mock) => ({
    useMutation: () => ({
      mutate: getMutate(),
      reset: jest.fn(),
      isLoading: false,
    }),
  });
  return {
    api: {
      suggestions: {
        getPending: {
          useInfiniteQuery: () => ({
            data: { pages: [{ suggestions: mockSuggestions }] },
          }),
        },
        approve: mutation(() => mockApprove),
        reject: mutation(() => mockReject),
        suggestEvent: mutation(() => mockSuggest),
      },
    },
  };
});
jest.mock('src/utils/services/TimelineService', () => ({
  useGetCategories: () => ({
    data: [
      createCategory({ id: 2, name: 'D&C/Revelations', items: [] }),
      createCategory({ id: 1, name: 'Plates', items: [] }),
    ],
  }),
}));

const createEvent = (fields: object = {}) => ({
  id: 'entry-1',
  eventId: 7,
  version: 3,
  kind: 'update',
  title: 'Newer',
  isGone: false,
  rows: [
    {
      field: 'text',
      label: 'Text',
      before: 'Old',
      now: 'Newer',
      after: 'Suggested',
      isConflict: false,
    },
  ],
  result: {
    text: 'Suggested',
    date: '1830',
    endDate: null,
    subcategory: null,
    topicIds: [1],
    links: [{ link: 'https://example.com/a' }],
  },
  links: [],
  duplicates: [],
  ...fields,
});
const createSuggestion = (...events: object[]) => ({
  id: 'change-1',
  summary: 'changed the event “Newer”',
  reason: null,
  authorName: 'Dana',
  via: 'MCP',
  clientName: 'Claude',
  createdAt: new Date('2026-12-26T12:00:00Z'),
  events,
});
const withConflict = (fields?: object) => {
  const event = createEvent(fields);
  return {
    ...event,
    rows: event.rows.map((x) => ({ ...x, isConflict: true })),
  };
};

beforeEach(() => jest.clearAllMocks());

describe('the review page', () => {
  it('makes the admin choose when something changed since', async () => {
    const user = userEvent.setup();
    mockSuggestions = [createSuggestion(withConflict())];
    render(<ReviewView />);
    const approve = screen.getByRole('button', { name: 'Approve' });
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
      'Dana suggested changing the event “Newer”'
    );
    for (const text of ['Old', 'Now: Newer', 'Suggested']) {
      expect(screen.getAllByText(text)).not.toHaveLength(0);
    }
    expect(approve).toBeDisabled();

    await user.click(screen.getByLabelText('Keep what it is now'));
    await user.click(approve);
    expect(mockApprove).toHaveBeenCalledWith({
      changeId: 'change-1',
      note: undefined,
      events: [
        {
          entryId: 'entry-1',
          version: 3,
          fields: {},
          choices: { text: 'current' },
        },
      ],
    });
  });

  it('only sends what the admin edits, with the version they saw', async () => {
    const user = userEvent.setup();
    mockSuggestions = [createSuggestion(createEvent())];
    const { rerender } = render(<ReviewView />);
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.type(screen.getByLabelText('What happened'), '!');

    // Approving another suggestion changed the event, and loaded this again
    const result = { ...createEvent().result, date: '1831' };
    mockSuggestions = [createSuggestion(createEvent({ version: 4, result }))];
    rerender(<ReviewView />);
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    expect(mockApprove).toHaveBeenCalledWith(
      expect.objectContaining({
        events: [
          {
            entryId: 'entry-1',
            version: 3,
            fields: { text: 'Suggested!' },
            choices: {},
          },
        ],
      })
    );
  });

  it('can approve some of the events', async () => {
    const user = userEvent.setup();
    mockSuggestions = [
      createSuggestion(createEvent(), createEvent({ id: 'entry-2' })),
    ];
    render(<ReviewView />);
    await user.click(screen.getByLabelText(/^Event 1/));
    await user.click(screen.getByRole('button', { name: 'Approve 1 of 2' }));
    expect(mockApprove).toHaveBeenCalledWith(
      expect.objectContaining({
        events: [expect.objectContaining({ entryId: 'entry-2' })],
      })
    );
  });

  it('needs a note to reject', async () => {
    const user = userEvent.setup();
    mockSuggestions = [createSuggestion(createEvent())];
    render(<ReviewView />);
    const reject = screen.getByRole('button', { name: 'Reject' });
    await user.click(reject);
    expect(screen.getByRole('alert')).toHaveTextContent('Write a note');
    expect(mockReject).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Note to the contributor'), 'No');
    await user.click(reject);
    expect(mockReject).toHaveBeenCalledWith({
      changeId: 'change-1',
      note: 'No',
    });
  });

  it('shows what strangers send as text, with the full address', () => {
    const link = 'https://example.com/a?b=<script>';
    mockSuggestions = [
      createSuggestion(
        createEvent({
          links: [
            {
              link,
              quotes: ['<b>Bold</b>'],
              isNew: true,
              isNewSite: true,
            },
            { link: 'javascript:alert(1)', quotes: [], isNew: true },
          ],
        })
      ),
    ];
    render(<ReviewView />);
    expect(screen.getByRole('link', { name: link })).toHaveAttribute(
      'rel',
      'noopener noreferrer nofollow'
    );
    expect(screen.getByText('<b>Bold</b>')).toBeInTheDocument();
    expect(screen.getByText('javascript:alert(1)').closest('a')).toBeNull();
    expect(
      screen.getByText('No event links to this website yet.')
    ).toBeInTheDocument();
  });
});

it('the form sends an event with its source, and needs a topic', async () => {
  const user = userEvent.setup();
  render(<SuggestForm />);
  await user.type(screen.getByLabelText('What happened'), 'Moroni appears');
  await user.type(screen.getByLabelText('Date'), '1823-09');
  await user.type(screen.getByLabelText('Link'), 'https://example.com/a');
  await user.type(screen.getByLabelText(/^The passage/), 'He appeared');
  const send = screen.getByRole('button', { name: 'Send for review' });
  await user.click(send);
  expect(screen.getByRole('alert')).toHaveTextContent('at least one topic');
  expect(mockSuggest).not.toHaveBeenCalled();

  await user.click(screen.getByLabelText('Plates'));
  await user.click(send);
  expect(mockSuggest).toHaveBeenCalledWith({
    text: 'Moroni appears',
    date: '1823-09',
    endDate: null,
    subcategory: null,
    topicIds: [1],
    links: [
      { link: 'https://example.com/a', note: undefined, quote: 'He appeared' },
    ],
    reason: undefined,
  });
});

describe('the preview on the form', () => {
  const getPreview = () =>
    screen.getByRole('region', { name: 'How it will look on the timeline' });
  const getEvent = () => within(getPreview()).getByRole('article');
  /** The preview loads on its own */
  const renderForm = async () => {
    render(<SuggestForm />);
    await screen.findByRole('article');
  };
  const type = async (label: string | RegExp, text: string) => {
    const input = screen.getByLabelText(label);
    await userEvent.clear(input);
    await userEvent.type(input, text);
  };

  it('shows examples until something is typed', async () => {
    await renderForm();
    for (const text of ['April 6, 1830', 'Topics', 'What happened']) {
      expect(within(getEvent()).getByText(text)).toBeInTheDocument();
    }
    expect(getEvent()).toHaveTextContent('Title of the source');
    expect(within(getEvent()).queryByRole('link')).toBeNull();
  });

  it('looks the same as the event on the timeline', async () => {
    await renderForm();
    await type('What happened', ' First line{Enter}Second line ');
    await type('Date', '1830-04-06');
    await type(/^End date/, '1830-04-09');
    await userEvent.click(screen.getByLabelText('D&C/Revelations'));
    await userEvent.click(screen.getByLabelText('Plates'));
    await type('Link', 'https://www.example.com/a?b=1&c=2');
    await type(/^Note for readers/, 'A letter');
    await userEvent.click(screen.getByRole('button', { name: 'Add a source' }));
    const [, second] = screen.getAllByLabelText('Link');
    if (!second) throw new Error('There is no second source');
    await userEvent.type(second, 'https://example.org/b');

    const item = createItem({
      text: 'First line\nSecond line',
      date: '1830-04-06',
      endDate: '1830-04-09',
      links: [
        { link: 'https://www.example.com/a?b=1&c=2', note: 'A letter' },
        { link: 'https://example.org/b' },
      ],
    });
    const [event] = getEvents([
      createCategory({ id: 1, name: 'Plates', items: [item] }),
      createCategory({ id: 2, name: 'D&C/Revelations', items: [item] }),
    ]);
    if (!event) throw new Error('There is no event');
    const { container } = render(
      <EventLayout
        className="flex"
        date={event.date}
        topics={event.topics.map(({ name }) => name).join(', ')}
        text={event.text}
        sources={event.sources.map((source, i) => (
          <EventSource key={i} {...source} />
        ))}
      />
    );
    expect(getEvent().outerHTML).toBe(container.innerHTML);
    expect(getEvent()).toHaveTextContent('April 6 to 9, 1830');
  });

  it.each(['183', '1830-', '1830-0', '1830-13', '1830-02-30', 'spring'])(
    'keeps the example date for "%s"',
    async (date) => {
      await renderForm();
      await type('Date', date);
      expect(getEvent()).toHaveTextContent('Example: April 6, 1830');
    }
  );

  it.each(['1830-04-', '1831', '1831-05', '1830-04-01'])(
    'leaves out the end date "%s"',
    async (endDate) => {
      await renderForm();
      await type('Date', '1830-04-06');
      await type(/^End date/, endDate);
      expect(within(getEvent()).getByText('April 6, 1830')).toHaveClass(
        'text-red'
      );
    }
  );

  it.each([
    'h',
    'https://',
    'https://www',
    'https://www.',
    'https://www.abc',
    'javascript:a.bc',
  ])('does not link to "%s", but shows the note', async (link) => {
    await renderForm();
    await type('Link', link);
    await type(/^Note for readers/, 'A letter');
    expect(getEvent()).toHaveTextContent('A letter · Example: its website');
    expect(within(getEvent()).queryByRole('link')).toBeNull();
  });

  it('is not read out while typing', async () => {
    await renderForm();
    expect(getPreview().closest('[aria-live], [role="status"]')).toBeNull();
    expect(
      getPreview().querySelector('[aria-live], [role="status"], [role="alert"]')
    ).toBeNull();
  });

  it('says what the inputs that readers do not see are for', async () => {
    await renderForm();
    const hints: [string | RegExp, RegExp][] = [
      ['Date', /Events without a date do not appear on the timeline/],
      [/^Subcategory/, /Groups events under a heading in essays/],
      [/^The passage/, /Only reviewers see it/],
      [/^Anything the reviewer/, /Only reviewers see it/],
    ];
    for (const [label, hint] of hints) {
      expect(screen.getByLabelText(label)).toHaveAccessibleDescription(hint);
    }
  });

  it('opens the page about AI in a new tab', async () => {
    await renderForm();
    const link = screen.getByRole('link', { name: /contribute with AI/ });
    expect(link).toHaveAttribute('href', '/contribute');
    expect(link).toHaveAttribute('target', '_blank');
  });
});
