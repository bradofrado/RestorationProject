import { z } from 'zod';

/** In the order that the filter shows them */
export const FEEDBACK_KINDS = [
  'missing_capability',
  'workaround',
  'confusing',
  'error',
  'suggestion',
] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

/** Which feedback the admin page shows */
export const feedbackFilterSchema = z.object({
  kind: z.enum(FEEDBACK_KINDS).optional(),
});
export type FeedbackFilter = z.infer<typeof feedbackFilterSchema>;
