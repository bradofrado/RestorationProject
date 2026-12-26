import { DateFormat } from '~/utils/utils';
import { groupBySubcategory } from '~/utils/timeline-items';
import { Citations } from '../Timeline/citations';
import { type RestorationTimelineItem } from '~/utils/types/timeline';
import {
  type ContentEditable,
  type ContentEditableBlur,
} from '../blocks/utils/types';
import React, { type CSSProperties, type ReactNode } from 'react';
import { AnnotationComponentProvider } from '../blocks/annotation/annotation-component-provider';
import { AnnotationMarkdown } from '../blocks/annotation/annotation-markdown';
import { type Annotation as AnnotationType } from '~/utils/types/annotation';

interface QuoteGroupsProps {
  items: RestorationTimelineItem[];
}

/** Cards of quotes, under the subcategory that they belong to */
export const QuoteGroups = ({ items }: QuoteGroupsProps) => {
  return (
    <ul className="flex flex-wrap gap-5">
      {groupBySubcategory(items).map(({ title, items }, i) => (
        <li
          key={i}
          className={`flex flex-col gap-3 ${
            // Groups of one quote can share a row
            items.length > 1 ? 'flex-[1_1_100%]' : 'flex-[1_1_min(280px,100%)]'
          }`}
        >
          {title && <h3 className="font-sans font-semibold">{title}</h3>}
          <ul className="flex flex-1 flex-wrap gap-5">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex min-w-0 flex-[1_1_min(280px,100%)]"
              >
                <TimelineQuoteCard item={item} />
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
};

type DisplayListProps<T extends ListItem> = DisplayListComponentPassthrough<T>;
export const DisplayList = <T extends ListItem>({
  items,
  ListComponent,
  contentEditable,
  onBlur,
  ...rest
}: DisplayListProps<T>) => {
  return (
    <>
      <ul className="list-disc space-y-2 py-2 pl-6 sm:px-10">
        {items.map((item, i) => {
          if (contentEditable === true || contentEditable === 'true') {
            return (
              <AnnotationComponentProvider
                key={i}
                value={item.text}
                onChange={(value) => onBlur?.(value, i)}
              >
                {({ onBlur: onAnnotationBlur }) => (
                  <ListComponent
                    item={item}
                    contentEditable={contentEditable}
                    onBlur={onAnnotationBlur}
                    {...rest}
                  />
                )}
              </AnnotationComponentProvider>
            );
          }
          return <ListComponent key={i} item={item} {...rest} />;
        })}
      </ul>
    </>
  );
};

type ListItem = {
  text: string;
};

export type DisplayListComponentPassthrough<T extends ListItem> = {
  ListComponent: DisplayListItemComponent<T>;
  items: T[];
} & ContentEditableBlur;

type DisplayListItemComponent<T extends ListItem> = (
  props: { item: T; style?: CSSProperties } & ContentEditable & {
      onBlur?: (e: React.FocusEvent) => void;
    }
) => JSX.Element;

export const DisplayListItem: DisplayListItemComponent<{ text: string }> =
  function ({ item, contentEditable, onBlur, style }) {
    return (
      <li
        onBlur={onBlur}
        contentEditable={contentEditable}
        suppressContentEditableWarning
        style={style}
        key={item.text}
      >
        <AnnotationMarkdown text={item.text} />
      </li>
    );
  };

interface QuoteCardProps {
  /** Who said it, and when */
  source?: ReactNode;
  links: AnnotationType[];
  style?: CSSProperties;
  children: ReactNode;
}

export const QuoteCard = ({
  source,
  links,
  style,
  children,
}: QuoteCardProps) => (
  <figure
    className="flex min-w-0 flex-1 flex-col gap-4 bg-tint p-7"
    style={style}
  >
    <blockquote className="font-serif text-lg leading-[1.6] [overflow-wrap:anywhere]">
      {children}
      <Citations links={links} />
    </blockquote>
    {source && (
      <figcaption className="font-sans text-[15px] leading-normal text-grey">
        {source}
      </figcaption>
    )}
  </figure>
);

/**
 * Splits text such as `"I saw him" - Emma Smith`. Text that does not end with
 * a name after the closing quotation mark stays whole.
 */
export const splitQuote = (text: string) => {
  const match = /^([\s\S]*["”'’])\s*[-–—]\s*([^"”]+)$/.exec(text.trim());
  return match?.[1] && match[2]
    ? { quote: match[1], name: match[2].trim() }
    : { quote: text, name: undefined };
};

const getQuoteSource = (item: RestorationTimelineItem, name?: string) => {
  const { date, endDate, type } = item;
  return [name, date && DateFormat.event({ date, endDate, type })]
    .filter(Boolean)
    .join(', ');
};

const TimelineQuoteCard = ({ item }: { item: RestorationTimelineItem }) => {
  const { quote, name } = splitQuote(item.text);
  return (
    <QuoteCard source={getQuoteSource(item, name)} links={item.links}>
      {quote}
    </QuoteCard>
  );
};

export const TimelineListItem: DisplayListItemComponent<
  RestorationTimelineItem
> = ({ item, contentEditable: _, ...rest }) => {
  const { quote, name } = splitQuote(item.text);
  return (
    <li {...rest}>
      <span className={name ? 'italic' : undefined}>{quote}</span>
      <span> – {getQuoteSource(item, name)}</span>
      <Citations links={item.links} />
    </li>
  );
};
