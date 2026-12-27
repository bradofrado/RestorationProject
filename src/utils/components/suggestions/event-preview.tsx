import { isWebLink } from '~/utils/essay-document/schema';
import { formatEventDate, getDateType, isEventDate } from '~/utils/event-date';
import { getTopicName } from '~/utils/get-events';
import { useGetCategories } from '~/utils/services/TimelineService';
import { getSource, UNTITLED } from '~/utils/sources';
import { EventLayout, EventSource } from '../Timeline/event-layout';
import { type EventValues, toFields } from './event-values';

/** Undefined until the date is complete. Ignores an end date that is refused. */
const describeDate = (date: string | null, endDate: string | null) => {
  if (!date || !isEventDate(date)) return undefined;
  const isEndComplete =
    endDate && isEventDate(endDate) && getDateType(endDate) === 'EXACT';
  return formatEventDate(date, isEndComplete ? endDate : null);
};

/** "https://www.a" is an address too, so this waits for a name like "a.org" */
const isCompleteLink = (link: string) =>
  isWebLink(link) &&
  /[^.]\.[^.]{2,}$/.test(new URL(link).hostname.replace(/^www\./, ''));

/** The event as the timeline will show it, with examples for what is missing */
export const EventPreview = ({ values }: { values: EventValues }) => {
  const topics = useGetCategories();
  const { text, date, endDate, topicIds } = toFields(values);
  const topicNames = (topics.data ?? [])
    .filter(({ id }) => topicIds.includes(id))
    .sort((a, b) => a.id - b.id)
    .map(({ name }) => getTopicName(name))
    .join(', ');

  return (
    <EventLayout
      className="flex"
      date={describeDate(date, endDate) ?? <Example>April 6, 1830</Example>}
      topics={topicNames || <Example>Topics</Example>}
      text={text || <Example>What happened</Example>}
      sources={values.links.map(({ link, note }, i) => (
        <PreviewSource key={i} link={link.trim()} note={note} />
      ))}
    />
  );
};

const PreviewSource = ({ link, note }: { link: string; note: string }) => {
  if (isCompleteLink(link))
    return <EventSource {...getSource({ link, note })} />;

  // A short note is the title of a source that has no other
  const source = getSource({ link: '', note });
  return (
    <EventSource
      title={
        source.title === UNTITLED ? (
          <Example>Title of the source</Example>
        ) : (
          source.title
        )
      }
      archive={<Example>its website</Example>}
      note={source.note}
    />
  );
};

const Example = ({ children }: { children: string }) => (
  <span className="font-normal text-gray-500">
    <span className="sr-only">Example: </span>
    {children}
  </span>
);
