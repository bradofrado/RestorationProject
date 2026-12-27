import { z } from 'zod4';
import {
  type EventSearch,
  getEventsById,
  listTopics,
  searchEvents,
} from '~/server/dao/eventDAO';
import { revalidateEvents } from '~/server/revalidate';
import { type Db } from '~/server/db';
import {
  createEvents,
  deleteEvents,
  type FoundDuplicate,
  updateEvents,
} from '~/server/services/events';
import { createTopic } from '~/server/services/topics';
import { isEventDate } from '~/utils/event-date';
import { DEFAULT_TOPIC_COLOR, type HexColor } from '~/utils/types/colors';
import { getChangeUrl } from '~/utils/types/history';
import { SUGGESTIONS_URL } from '~/utils/types/suggestions';
import { getSiteUrl } from './config';
import { defineTool, type Tool } from './tool';

const MAX_BATCH = 50;
const MAX_PAGE = 50;
/** For each event. The next call shows the others, if they are not the same. */
const MAX_DUPLICATES = 20;
const MAX_TEXT = 5000;

const text = (max = MAX_TEXT) => z.string().trim().min(1).max(max);

const eventId = z.number().int().describe('The id of an event');
const date = z
  .string()
  .refine(isEventDate, 'Must be a date such as 1830-04-06, 1830-04 or 1830');
const link = z.url({ protocol: /^https?$/ }).max(2000);
const quote = text().describe(
  'The passage that supports the event, copied exactly from the page at this link. Never written from memory.'
);
const note = text()
  .optional()
  .describe(
    'Shown to readers with the link, such as a title or page number. Says so when the link is a secondary site because no original was found.'
  );

/** Both tools that write links say this, because not every app shows the guide */
const PREFER_ORIGINALS =
  'Look first for the original source, such as on the Joseph Smith Papers, in the Church History Library, in the BYU digital collections or as a scan on archive.org. Link to a secondary site that quotes it only when no original can be found, and say so in the note.';

const eventFields = {
  date: date
    .nullable()
    .describe(
      '1830-04-06, 1830-04 or 1830, only as exact as the source says. Null when not even the year is known, which keeps it off the timeline.'
    ),
  endDate: date
    .nullable()
    .optional()
    .describe('The last day, such as 1830-04-09. Needs an exact date.'),
  text: text().describe(
    'What happened, in one or two neutral sentences that say whose account it is'
  ),
  subcategory: text(200)
    .nullable()
    .optional()
    .describe('A subcategory that the topic already has, from list_topics'),
  topicIds: z
    .array(z.number().int())
    .min(1)
    .max(20)
    .describe('The ids of its topics, from list_topics or create_topic'),
};

export const reason = text(500).describe(
  'Why this change is made, for the change log'
);
const suggest = z
  .boolean()
  .default(false)
  .describe(
    'Send it for an admin to review instead of changing the site now. Only when the person asks for that. What people who are not editors send is always reviewed first.'
  );

/** Says what happened, so that Claude can tell the person */
const describeOutcome = (changeId: string | null, isSuggestion: boolean) => {
  if (!changeId) {
    return {
      status: 'nothing_changed',
      message: 'The events already were like this.',
    };
  }
  return isSuggestion
    ? {
        status: 'sent_for_review',
        message:
          'The site has not changed. An admin has to approve this first. The person can follow it at the url.',
        changeId,
        url: getSiteUrl(SUGGESTIONS_URL),
      }
    : {
        status: 'applied',
        message: 'This is live on the site.',
        changeId,
        url: getSiteUrl(getChangeUrl(changeId)),
      };
};

const finish = async (
  db: Db,
  changeId: string | null,
  isSuggestion: boolean
) => {
  if (changeId && !isSuggestion) await revalidateEvents(db);
  return describeOutcome(changeId, isSuggestion);
};

const describeDuplicates = (duplicates: FoundDuplicate[][]) => ({
  status: 'nothing_added',
  message:
    'Some of these events may already be there. Update the existing event, or send the same call again with notDuplicatesOf listing the ids of those that are different events. One without a text was suggested by someone else and waits for review, so only the person can say whether to send this one too.',
  likelyDuplicates: duplicates.flatMap((list, i) =>
    list.length
      ? {
          item: `events.${i}`,
          existing: list.slice(0, MAX_DUPLICATES),
          notShown: Math.max(0, list.length - MAX_DUPLICATES),
        }
      : []
  ),
});

const searchEventsTool = defineTool({
  name: 'search_events',
  title: 'Search events',
  description:
    'Finds timeline events by words, topic, dates or link, oldest first. An event has to match everything that is given.',
  annotations: { readOnlyHint: true, openWorldHint: false },
  inputSchema: z.strictObject({
    words: text(200)
      .optional()
      .describe(
        'Every word has to be in the text, the topics, the subcategory or the notes of the links. Use few words.'
      ),
    topicId: z.number().int().optional().describe('From list_topics'),
    subcategory: text(200).optional().describe('From list_topics'),
    from: date
      .optional()
      .describe('Events on or after this day, month or year, such as 1830-04'),
    to: date
      .optional()
      .describe('Events on or before this day, month or year, such as 1831'),
    link: text(2000)
      .optional()
      .describe('Events with this link, or a link that contains this address'),
    limit: z
      .number()
      .int()
      .min(1)
      .max(MAX_PAGE)
      .default(20)
      .describe('How many events to return'),
    offset: z
      .number()
      .int()
      .min(0)
      .default(0)
      .describe('The nextOffset of the last answer, for the next page'),
  }),
  run: ({ limit, offset, ...search }, { db }) =>
    searchEvents(db, search satisfies EventSearch, { limit, offset }),
});

const getEventsTool = defineTool({
  name: 'get_events',
  title: 'Get events',
  description:
    'Reads events by id, with the version that update_events needs. Lists the ids that do not exist or were deleted.',
  annotations: { readOnlyHint: true, openWorldHint: false },
  inputSchema: z.strictObject({
    ids: z
      .array(eventId)
      .min(1)
      .max(MAX_PAGE)
      .describe('The ids of the events, from search_events'),
  }),
  run: async ({ ids }, { db }) => {
    const events = await getEventsById(db, ids);
    return {
      events,
      notFound: ids.filter((id) => !events.some((x) => x.id === id)),
    };
  },
});

const listTopicsTool = defineTool({
  name: 'list_topics',
  title: 'List topics',
  description:
    'Lists the topics that events belong to, with their subcategories and how many events each one has.',
  annotations: { readOnlyHint: true, openWorldHint: false },
  inputSchema: z.strictObject({}),
  run: async (_, { db }) => ({ topics: await listTopics(db) }),
});

const createTopicTool = defineTool({
  name: 'create_topic',
  title: 'Create a topic',
  description:
    'Creates an empty topic that events can be filed under, as one change that can be undone. Only for editors and admins of the site. Call list_topics first, and use a topic that is already there if one fits. Show the person the name and wait for a yes first.',
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  inputSchema: z.strictObject({
    name: text(200).describe(
      'A short name that readers see, such as Book of Mormon Translation'
    ),
    color: z
      .string()
      .regex(/^#[0-9a-f]{6}$/i, 'Must be a color such as #5583b4')
      .optional()
      .describe(
        'The color of its events on the timeline, such as #5583b4. Leave it out unless the person wants a certain color.'
      ),
    reason,
  }),
  run: async ({ name, color, reason }, { db, actor }) => {
    const { topic, changeId } = await createTopic({
      db,
      actor,
      reason,
      topic: {
        name,
        color: (color as HexColor | undefined) ?? DEFAULT_TOPIC_COLOR,
        // Only the website can link a topic to an essay
        pageId: null,
      },
    });
    return { ...(await finish(db, changeId, false)), topicId: topic.id };
  },
});

const addEventsTool = defineTool({
  name: 'add_events',
  title: 'Add events',
  description: `Adds 1 to 50 events as one change that can be undone together. Every event needs a link, and a quote for each link. ${PREFER_ORIGINALS} If some may already be there, it adds nothing and returns those. Show the person the events and wait for a yes first.`,
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  inputSchema: z.strictObject({
    events: z
      .array(
        z.strictObject({
          ...eventFields,
          links: z
            .array(
              z.strictObject({
                link: link.describe('The address of the source'),
                quote,
                note,
              })
            )
            .min(1, 'An event needs a link')
            .max(20)
            .describe('The sources that support the event'),
        })
      )
      .min(1)
      .max(MAX_BATCH)
      .describe('The events to add'),
    reason,
    notDuplicatesOf: z
      .array(z.union([z.number().int(), z.string()]))
      .max(1000)
      .default([])
      .describe(
        'The ids of likely duplicates from an earlier answer that you compared, and that are different events'
      ),
    suggest,
  }),
  run: async ({ events, reason, notDuplicatesOf, suggest }, { db, actor }) => {
    const answer = await createEvents({
      db,
      actor,
      reason,
      notDuplicatesOf,
      isSuggestion: suggest,
      events: events.map(({ links, endDate, subcategory, ...event }) => ({
        ...event,
        endDate: endDate ?? null,
        subcategory: subcategory ?? null,
        // Only the website can place an event on a map
        x: null,
        y: null,
        mapImage: null,
        links: links.map(({ link, note }) => ({ link, note })),
        quotes: links.map(({ link, quote }) => ({ link, quote })),
      })),
    });
    if (answer.duplicates) return describeDuplicates(answer.duplicates);
    return {
      ...(await finish(db, answer.changeId, answer.isSuggestion)),
      // A suggested event has no id until it is approved
      ...(!answer.isSuggestion && {
        eventIds: answer.events.map(({ id }) => id),
      }),
    };
  },
});

const updateEventsTool = defineTool({
  name: 'update_events',
  title: 'Update events',
  description: `Changes 1 to 50 events as one change that can be undone together. Send only the fields that change. A new link, date or text needs a quote, but fixing typos in the text does not. For a new link: ${PREFER_ORIGINALS} Show the person the changes and wait for a yes first.`,
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false,
  },
  inputSchema: z.strictObject({
    events: z
      .array(
        z.strictObject({
          id: eventId,
          version: z
            .number()
            .int()
            .describe(
              'The version from get_events. It is refused when someone changed the event since.'
            ),
          ...z.object(eventFields).partial().shape,
          links: z
            .array(
              z.strictObject({
                link: text(2000).describe('The address of the source'),
                note,
              })
            )
            .min(1, 'An event needs a link')
            .max(50)
            .optional()
            .describe(
              'All of its links. This replaces the old ones, so include those that stay.'
            ),
          quotes: z
            .array(
              z.strictObject({
                link: text(2000).describe('One of the links of the event'),
                quote,
              })
            )
            .max(50)
            .optional()
            .describe(
              'One for each link that is new, and at least one when the date or text changes. Not needed when the text only gets typos fixed.'
            ),
        })
      )
      .min(1)
      .max(MAX_BATCH)
      .describe('The events to change'),
    reason,
    suggest,
  }),
  run: async ({ events, reason, suggest }, { db, actor }) => {
    const {
      events: changed,
      changeId,
      isSuggestion,
    } = await updateEvents({
      db,
      actor,
      events,
      reason,
      isSuggestion: suggest,
    });
    return {
      ...(await finish(db, changeId, isSuggestion)),
      ...(!isSuggestion && {
        events: changed.map(({ id, version }) => ({ id, version })),
      }),
    };
  },
});

const deleteEventsTool = defineTool({
  name: 'delete_events',
  title: 'Delete events',
  description:
    'Deletes 1 to 50 events as one change that can be undone together. Show the person the events and wait for a yes first.',
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false,
  },
  inputSchema: z.strictObject({
    ids: z
      .array(eventId)
      .min(1)
      .max(MAX_BATCH)
      .describe('The ids of the events to delete'),
    reason,
    suggest,
  }),
  run: async ({ ids, reason, suggest }, { db, actor }) => {
    const { changeId, isSuggestion } = await deleteEvents({
      db,
      actor,
      ids,
      reason,
      isSuggestion: suggest,
    });
    return await finish(db, changeId, isSuggestion);
  },
});

export const EVENT_TOOLS: Tool[] = [
  searchEventsTool,
  getEventsTool,
  listTopicsTool,
  createTopicTool,
  addEventsTool,
  updateEventsTool,
  deleteEventsTool,
];
