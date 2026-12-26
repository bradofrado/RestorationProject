import React from 'react';
import { SiteFooter } from './site-footer';
import { SiteHeader } from './site-header';

export const Layout = ({ children }: React.PropsWithChildren) => {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <SiteFooter />
    </div>
  );
};
