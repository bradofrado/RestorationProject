import { type EssayRole } from '@prisma/client';

/** What someone may do with one essay. The table is in section 8 of the spec. */
export interface EssayAccess {
  /** Null for someone who can only see what is published */
  role: EssayRole | 'ADMIN' | null;
  /** The draft and its history */
  canRead: boolean;
  /** The draft */
  canEdit: boolean;
  /** Publishing, the details, the people, and deleting it */
  canManage: boolean;
}

export const getEssayAccess = (role: EssayAccess['role']): EssayAccess => {
  const canManage = role === 'OWNER' || role === 'ADMIN';
  const canEdit = canManage || role === 'EDITOR';
  return { role, canManage, canEdit, canRead: canEdit || role === 'VIEWER' };
};

export const ESSAY_ROLES = ['OWNER', 'EDITOR', 'VIEWER'] as const;
/** Owners make someone an owner after they accept, with their name in view */
export const INVITE_ROLES = ['EDITOR', 'VIEWER'] as const;

export const ESSAY_ROLE_NAMES: Record<EssayRole, string> = {
  OWNER: 'Owner',
  EDITOR: 'Editor',
  VIEWER: 'Viewer',
};

export const getInviteUrl = (token: string) => `/invites/${token}`;
