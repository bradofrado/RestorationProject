import { type PropsWithChildren } from 'react';
import { getAccount } from '~/server/auth';
import { RefusalNotice } from './refusal-notice';

/** Holds Clerk's form, or says why the person who signed in has no account */
export const AuthPage = async ({ children }: PropsWithChildren) => {
  const { refusal } = await getAccount();

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4 py-12">
      {refusal ? <RefusalNotice message={refusal} /> : children}
    </main>
  );
};
