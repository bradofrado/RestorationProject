import userEvent from '@testing-library/user-event';
import ContributePage from '~/app/(layout)/contribute/page';
import { SiteFooter } from '~/utils/components/page/site-footer';
import { setUrl } from './navigation-mock';
import { render, screen } from './util';

jest.mock('next/navigation', () =>
  jest.requireActual<typeof import('./navigation-mock')>('./navigation-mock')
);

const ADDRESS = 'https://witnessesoftherestoration.com/mcp';
const tab = (name: string) => screen.getByRole('tab', { name });

describe('/contribute', () => {
  beforeEach(() => setUrl('/contribute'));

  it('is linked from the footer', () => {
    render(<SiteFooter />);
    expect(
      screen.getByRole('link', { name: 'How to contribute' })
    ).toHaveAttribute('href', '/contribute');
  });

  it('shows the steps for Claude first', () => {
    render(<ContributePage />);
    expect(tab('Claude')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Add custom connector')).toBeInTheDocument();
    expect(screen.queryByText('Add custom MCP server')).toBeNull();
  });

  it.each([
    ['chatgpt', 'ChatGPT'],
    ['claude', 'Claude'],
    ['other', 'Claude'],
  ])('opens the tab for ?app=%s', (app, name) => {
    setUrl(`/contribute?app=${app}`);
    render(<ContributePage />);
    expect(tab(name)).toHaveAttribute('aria-selected', 'true');
  });

  it('says which ChatGPT plans work, and links to the form', () => {
    setUrl('/contribute?app=chatgpt');
    render(<ContributePage />);
    expect(screen.getByRole('note')).toHaveTextContent(
      'Business, Enterprise or Edu'
    );
    expect(
      screen.getByRole('link', { name: 'Suggest an event' })
    ).toHaveAttribute('href', '/suggestions/new');
  });

  it('changes tab with a click or the arrow keys, and keeps it in the address', async () => {
    const user = userEvent.setup();
    render(<ContributePage />);
    await user.click(tab('ChatGPT'));
    expect(tab('ChatGPT')).toHaveAttribute('aria-selected', 'true');
    expect(window.location.search).toBe('?app=chatgpt');

    await user.keyboard('{ArrowLeft}');
    expect(tab('Claude')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Claude')).toHaveFocus();
    expect(window.location.search).toBe('?app=claude');
  });

  it('copies the address', async () => {
    const user = userEvent.setup();
    render(<ContributePage />);
    await user.click(screen.getByRole('button', { name: 'Copy address' }));
    expect(await screen.findByText('Copied')).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe(ADDRESS);
  });

  it('says so when the browser refuses to copy', async () => {
    const user = userEvent.setup();
    jest
      .spyOn(navigator.clipboard, 'writeText')
      .mockRejectedValueOnce(new Error('denied'));
    render(<ContributePage />);
    await user.click(screen.getByRole('button', { name: 'Copy address' }));
    expect(await screen.findByText(/Could not copy/)).toBeInTheDocument();
  });
});
