import { LogoutButton } from './logout-button';

/** For someone who signed in but gets no account */
export const RefusalNotice = ({ message }: { message: string }) => (
  <div
    role="alert"
    className="bg-tint px-gutter py-3 text-center text-sm text-ink"
  >
    {message} <LogoutButton />
  </div>
);
