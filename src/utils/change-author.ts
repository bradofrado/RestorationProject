import { type ChangeVia } from '@prisma/client';

/** Who made a change, such as "Claude for Dana" */
export const getAuthorName = ({
  authorName,
  via,
  clientName,
}: {
  authorName: string;
  via: ChangeVia;
  clientName: string | null;
}) =>
  via === 'MCP' ? `${clientName ?? 'Claude'} for ${authorName}` : authorName;
