import { type GetServerSideProps } from 'next';
import { type FC } from 'react';
import { getViewer } from '~/server/auth';
import { type User, type UserRole } from '~/utils/types/auth';
import { isNotRole } from '~/utils/utils';
import { redirect as redirectNext } from 'next/navigation';

type RequireRouteProps = {
  redirect: string;
  check?: (viewer: User) => boolean;
};
export const requireRoute =
  ({ redirect, check }: RequireRouteProps) =>
  (Component: FC<{ viewer: User }>) =>
    async function ComponentWithViewer() {
      const viewer = await getViewer();

      if (!viewer || (check && check(viewer))) {
        redirectNext(redirect);
      }

      return <Component viewer={viewer} />;
    };

export const requireAuth = requireRoute({ redirect: '/login' });

export const requireRole = (role: UserRole) =>
  requireRoute({
    redirect: '/',
    check: isNotRole(role, (viewer) => viewer.role),
  });

export const defaultGetServerProps: GetServerSideProps = () =>
  new Promise((resolve) => resolve({ props: {} }));
