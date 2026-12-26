import { type Session } from 'next-auth';

/** Whether someone can see and change essays that are not published */
export const canEdit = (session: Session | null) =>
  session?.user?.role === 'edit' || session?.user?.role === 'admin';
