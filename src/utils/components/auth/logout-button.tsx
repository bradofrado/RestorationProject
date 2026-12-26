'use client';

import { useClerk } from '@clerk/nextjs';

export const LogoutButton = () => {
  const { signOut } = useClerk();
  return (
    <button
      type="button"
      className="font-semibold leading-6 text-primary hover:text-opacity-80"
      onClick={() => void signOut({ redirectUrl: '/login' })}
    >
      Logout
    </button>
  );
};
