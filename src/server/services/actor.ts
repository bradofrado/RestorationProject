import { type User, type UserRole } from '~/utils/types/auth';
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

export const websiteActor = ({ id, name, role }: User): Actor => ({
  userId: id,
  name,
  role,
  via: 'WEBSITE',
});

/** Every service that writes to events, topics or essays calls this first */
export const requireEditor = ({ role }: Actor) => {
  if (role !== 'edit' && role !== 'admin') {
    throw new ServiceError(
      'UNAUTHORIZED',
      'Only editors and admins can do this'
    );
  }
};

export const requireAdmin = ({ role }: Actor) => {
  if (role !== 'admin') {
    throw new ServiceError('UNAUTHORIZED', 'Only admins can do this');
  }
};
