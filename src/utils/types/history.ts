import { z } from 'zod';

export const HISTORY_TYPES = ['event', 'topic', 'essay'] as const;
export const HISTORY_SOURCES = ['WEBSITE', 'MCP'] as const;

/** Which changes the history page shows */
export const historyFilterSchema = z.object({
  /** Only this change */
  id: z.string().optional(),
  authorId: z.string().optional(),
  via: z.enum(HISTORY_SOURCES).optional(),
  type: z.enum(HISTORY_TYPES).optional(),
  /** Only this event, topic or essay, which also needs `type` */
  itemId: z.string().optional(),
});
export type HistoryFilter = z.infer<typeof historyFilterSchema>;

export const getChangeUrl = (id: string) =>
  `/edit/history?id=${encodeURIComponent(id)}`;

export const getHistoryUrl = (
  type: (typeof HISTORY_TYPES)[number],
  id: string | number
) => `/edit/history?type=${type}&itemId=${encodeURIComponent(id)}`;
