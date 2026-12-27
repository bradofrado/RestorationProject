import { z } from 'zod';
import { eventFieldsSchema } from './timeline';

/** Where people see what happened to their suggestions */
export const SUGGESTIONS_URL = '/suggestions';
export const SUGGEST_URL = '/suggestions/new';

export const MAX_OPEN_SUGGESTIONS = 20;

/** What a suggestion can change on an event. Only editors use the map. */
export const SUGGESTED_FIELDS = [
  'text',
  'date',
  'endDate',
  'subcategory',
  'topicIds',
  'links',
] as const;
export type SuggestedField = (typeof SUGGESTED_FIELDS)[number];

const MAX_TEXT = 5000;
const text = (max = MAX_TEXT) => z.string().trim().min(1).max(max);
const linkSchema = z.object({
  link: text(2000),
  note: text().optional(),
});

const suggestedFieldsSchema = eventFieldsSchema
  .pick({ date: true, endDate: true })
  .extend({
    text: text(),
    subcategory: text(200).nullable(),
    topicIds: z.array(z.number().int()).max(20),
    links: z.array(linkSchema).max(50),
  });
export type SuggestedFields = z.infer<typeof suggestedFieldsSchema>;

/** A new event from the form. The service checks the dates and links. */
export const suggestedEventSchema = suggestedFieldsSchema.extend({
  topicIds: suggestedFieldsSchema.shape.topicIds.min(1),
  links: z
    .array(linkSchema.extend({ quote: text().optional() }))
    .min(1)
    .max(20),
  reason: text(500).optional(),
});

const noteSchema = text(2000);

/** What an admin decided about one event of a suggestion */
const decisionSchema = z.object({
  entryId: z.string(),
  /** Of the event that the admin saw. Null for a new event. */
  version: z.number().int().nullable(),
  /** What the admin typed, which replaces what was suggested */
  fields: suggestedFieldsSchema.partial().optional(),
  /** Needed for each field that changed since the suggestion was sent */
  choices: z
    .record(z.enum(SUGGESTED_FIELDS), z.enum(['suggested', 'current']))
    .optional(),
});
export type Decision = z.infer<typeof decisionSchema>;

/** The events that are not in `events` keep waiting for review */
export const approveSuggestionSchema = z.object({
  changeId: z.string(),
  events: z.array(decisionSchema).min(1),
  note: noteSchema.optional(),
});

export const rejectSuggestionSchema = z.object({
  changeId: z.string(),
  note: noteSchema,
});
