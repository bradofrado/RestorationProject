import { type User } from './types/auth';

/** Whether someone can see and change essays that are not published */
export const canEdit = (viewer: Pick<User, 'role'> | null) =>
  viewer?.role === 'edit' || viewer?.role === 'admin';
