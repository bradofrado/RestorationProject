import { ClerkProvider } from '@clerk/nextjs';
import { type Metadata } from 'next';
import { Libre_Caslon_Text, Public_Sans } from 'next/font/google';
import { Suspense } from 'react';
import '~/styles/globals.css';
import { QueryStateProvider } from '~/utils/components/hooks/query-state';
import { LocalizationProvider } from '~/utils/localization';
import { ServiceContainer } from '~/utils/react-service-container';
import { TrpcProvider } from '~/utils/trpc';

const publicSans = Public_Sans({
  subsets: ['latin'],
  variable: '--font-public-sans',
});

const libreCaslon = Libre_Caslon_Text({
  subsets: ['latin'],
  weight: ['400', '700'],
  variable: '--font-libre-caslon',
});

/** Makes Clerk's forms look like the rest of the site */
const clerkAppearance = {
  variables: {
    colorPrimary: '#1b2a41',
    colorDanger: '#b3283a',
    colorForeground: '#1b2a41',
    colorMutedForeground: '#56606e',
    borderRadius: '0.375rem',
    fontFamily: 'var(--font-public-sans), Arial, sans-serif',
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${publicSans.variable} ${libreCaslon.variable}`}
    >
      <body>
        <ClerkProvider
          appearance={clerkAppearance}
          signInUrl="/login"
          signUpUrl="/signup"
          signInFallbackRedirectUrl="/timeline"
          signUpFallbackRedirectUrl="/profile"
        >
          <Suspense>
            <QueryStateProvider>
              <TrpcProvider>
                <ServiceContainer providers={[]}>
                  <LocalizationProvider>{children}</LocalizationProvider>
                </ServiceContainer>
              </TrpcProvider>
            </QueryStateProvider>
          </Suspense>
        </ClerkProvider>
      </body>
    </html>
  );
}

export const metadata: Metadata = {
  title: {
    default: 'Witnesses of the Restoration',
    template: '%s | Witnesses of the Restoration',
  },
  description:
    'A timeline and essays built from primary accounts, for individual study.',
};
