import { SiteNav } from '~/utils/components/page/site-nav';
import { setUrl } from './navigation-mock';
import { render, screen } from './util';

jest.mock('next/navigation', () =>
  jest.requireActual<typeof import('./navigation-mock')>('./navigation-mock')
);

describe('<SiteNav/>', () => {
  it('links to the sign-in page', () => {
    render(<SiteNav dark={false} isSignedIn={false} />);
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/login'
    );
    expect(screen.queryByRole('link', { name: 'Profile' })).toBeNull();
  });

  it('links to the profile when signed in', () => {
    render(<SiteNav dark isSignedIn />);
    expect(screen.getByRole('link', { name: 'Profile' })).toHaveAttribute(
      'href',
      '/profile'
    );
    expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();
  });

  it('marks the current section', () => {
    setUrl('/essays/plates');
    render(<SiteNav dark={false} isSignedIn={false} />);
    expect(screen.getByRole('link', { name: 'Essays' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(screen.getByRole('link', { name: 'Timeline' })).not.toHaveAttribute(
      'aria-current'
    );
  });
});
