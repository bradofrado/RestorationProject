import { type PublicEvent, type TopicCount } from './events';
import { formatEventDate, getYear } from './event-date';
import { getSource } from './sources';
import { type TimelineCategory } from './types/timeline';

export const getTopicName = (name: string) =>
  name === 'D&C/Revelations' ? 'Revelations' : name;

/**
 * Lists the dated events in order. An event in several topics shows up in each
 * of their categories, but only once here.
 */
export const getEvents = (categories: TimelineCategory[]): PublicEvent[] => {
  const events = new Map<number, PublicEvent & { time: number }>();

  for (const category of categories) {
    const topic = { id: category.id, name: getTopicName(category.name) };
    for (const { id, date, endDate, sortTime, text, links } of category.items) {
      if (!date) continue;

      const event = events.get(id);
      if (event) {
        event.topics.push(topic);
        continue;
      }

      events.set(id, {
        id,
        time: sortTime ?? 0,
        year: getYear(date),
        date: formatEventDate(date, endDate),
        text,
        topics: [topic],
        sources: links.map(getSource),
      });
    }
  }

  return Array.from(events.values())
    .sort((a, b) => a.time - b.time || a.id - b.id)
    .map(({ time: _, ...event }) => event);
};

/** Topics that have events, the one with the most first */
export const getTopics = (
  categories: TimelineCategory[],
  events: PublicEvent[]
): TopicCount[] =>
  countTopics(
    categories,
    events.map(({ topics }) => ({ topicIds: topics.map(({ id }) => id) }))
  );

export const countTopics = (
  topics: Pick<TimelineCategory, 'id' | 'name' | 'pageId'>[],
  events: { topicIds: number[] }[]
): TopicCount[] =>
  topics
    .map(({ id, name, pageId }) => ({
      id,
      name: getTopicName(name),
      pageId,
      count: events.filter(({ topicIds }) => topicIds.includes(id)).length,
    }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'en'));
