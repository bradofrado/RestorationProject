import { type User } from './types/auth';

/** Whether someone can change events and topics, and make new essays */
export const canEdit = (viewer: Pick<User, 'role'> | null) =>
  viewer?.role === 'edit' || viewer?.role === 'admin';
