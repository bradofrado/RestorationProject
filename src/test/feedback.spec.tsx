import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import FeedbackPage from '~/app/(layout)/edit/feedback/page';
import { FeedbackView } from '~/utils/components/feedback/feedback-view';

// A page is an async function, which the type of a page does not say
const openPage = FeedbackPage as () => Promise<React.ReactElement>;

const mockQuery = jest.fn();
const mockGetViewer = jest.fn();

jest.mock('src/utils/api', () => ({
  api: {
    feedback: {
      getFeedback: {
        useInfiniteQuery: (input: object) => mockQuery(input) as object,
      },
    },
  },
}));
jest.mock('src/server/auth', () => ({
  getViewer: () => mockGetViewer() as object,
}));
jest.mock('src/app/(layout)/edit/edit-tabs', () => ({
  EditTabs: ({ tab }: { tab: string }) => <p>The tab {tab}</p>,
}));
jest.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`Sent to ${url}`);
  },
}));

const createFeedback = (fields: object = {}) => ({
  id: 'feedback-1',
  kind: 'missing_capability',
  goal: 'Attach a photo',
  detail: 'No tool takes images',
  toolsTried: ['add_events'],
  blocked: true,
  fromUser: false,
  clientName: 'Claude',
  senderName: 'Dana',
  createdAt: new Date('2026-12-26T12:00:00Z'),
  ...fields,
});
const show = (...feedback: object[]) => {
  mockQuery.mockReturnValue({ data: { pages: [{ feedback }] } });
  render(<FeedbackView />);
};

const pickKind = async (from: string, to: string) => {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: `Kind: ${from}` }));
  await user.click(await screen.findByRole('menuitem', { name: to }));
};

describe('the list', () => {
  it('shows the kind, who sent it, the app and whether they were blocked', () => {
    show(createFeedback());
    const item = screen.getByRole('listitem');
    for (const text of [
      'Something is missing · Blocked',
      'Attach a photo',
      'No tool takes images',
      'Tools tried: add_events',
      'Claude for Dana',
    ]) {
      expect(item).toHaveTextContent(text);
    }
    expect(item).not.toHaveTextContent('who asked to send it');
  });

  it('shows the text as plain text', () => {
    const html = '<img src="x" alt="bad"> [link](https://example.com)';
    show(createFeedback({ goal: html, detail: html, blocked: false }));
    expect(screen.getAllByText(html)).toHaveLength(2);
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByText(/Blocked/)).toBeNull();
  });

  it('filters by kind', async () => {
    show();
    expect(screen.getByText('No feedback to show.')).toBeInTheDocument();
    expect(mockQuery).toHaveBeenLastCalledWith({ kind: undefined });
    await pickKind('All', 'Suggestion');
    expect(mockQuery).toHaveBeenLastCalledWith({ kind: 'suggestion' });
    await pickKind('Suggestion', 'All');
    expect(mockQuery).toHaveBeenLastCalledWith({ kind: undefined });
  });
});

describe('/edit/feedback', () => {
  it.each([
    ['signed out', null, '/login'],
    ['a user', { role: 'user' }, '/'],
    ['an editor', { role: 'edit' }, '/'],
  ])('sends someone who is %s away', async (_, viewer, url) => {
    mockGetViewer.mockResolvedValue(viewer);
    await expect(openPage()).rejects.toThrow(`Sent to ${url}`);
  });

  it('opens for admins', async () => {
    mockGetViewer.mockResolvedValue({ role: 'admin' });
    render(<>{await openPage()}</>);
    expect(screen.getByText('The tab feedback')).toBeInTheDocument();
  });
});
