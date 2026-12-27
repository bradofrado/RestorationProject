import { canEdit } from '~/utils/can-edit';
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

/** Whether what this person sends to an event has to be approved first */
export const mustSuggest = ({ role }: Actor) => !canEdit({ role });

/**
 * Every service that writes to events, topics or essays calls this first,
 * unless it saves a suggestion instead
 */
export const requireEditor = ({ role }: Actor) => {
  if (!canEdit({ role })) {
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
