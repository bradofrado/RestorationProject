import { type Visitor } from './client';

export const EDITORS = ['edit', 'admin'] as const;
export const NOT_EDITORS: Visitor[] = ['signed out', 'user'];
