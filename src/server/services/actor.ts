import { type Session } from 'next-auth';
import { type UserRole } from '~/utils/types/auth';
import { ServiceError } from './error';

/** Who makes a change, and how it reached the site */
export interface Actor {
  userId: string;
  name: string;
  role: UserRole;
  via: 'WEBSITE' | 'MCP' | 'SYSTEM';
  /** The app that sent it, such as Claude, when it was not the website */
  clientName?: string;
}

export const websiteActor = ({ user }: Session): Actor => ({
  userId: user.id,
  name: user.name,
  role: user.role,
  via: 'WEBSITE',
});

/** Every service that writes calls this first */
export const requireEditor = ({ role }: Actor) => {
  if (role !== 'edit' && role !== 'admin') {
    throw new ServiceError(
      'UNAUTHORIZED',
      'Only editors and admins can do this'
    );
  }
};
