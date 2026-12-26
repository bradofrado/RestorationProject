import { type Prisma } from '@prisma/client';
import { prisma } from '~/server/db';

/** How the site has stored most dates: midnight in Utah */
export const midnightInUtah = (day: string) => new Date(`${day}T06:59:56Z`);

export const seedTopic = (
  data: Partial<Prisma.TimelineCategoryUncheckedCreateInput> = {}
) =>
  prisma.timelineCategory.create({
    data: { name: 'Translation', color: '#ad643a', ...data },
  });

export const seedEvent = ({
  topicIds = [],
  ...data
}: Partial<Prisma.TimelineItemUncheckedCreateInput> & {
  topicIds?: number[];
} = {}) =>
  prisma.timelineItem.create({
    data: {
      text: 'Joseph obtains the plates',
      date: midnightInUtah('1827-09-22'),
      type: 'EXACT',
      links: JSON.stringify([{ link: 'https://example.com/plates' }]),
      categories: { connect: topicIds.map((id) => ({ id })) },
      ...data,
    },
  });

/** Everything stored about events and topics, to show that nothing changed */
export const readTimeline = async () => ({
  events: await prisma.timelineItem.findMany({
    include: { categories: { select: { id: true }, orderBy: { id: 'asc' } } },
    orderBy: { id: 'asc' },
  }),
  topics: await prisma.timelineCategory.findMany({ orderBy: { id: 'asc' } }),
});

/** The stored event, with the ids of its topics */
export const readEvent = async (id: number) => {
  const { categories, ...event } = await prisma.timelineItem.findUniqueOrThrow({
    where: { id },
    include: { categories: { select: { id: true }, orderBy: { id: 'asc' } } },
  });
  return { ...event, topicIds: categories.map(({ id }) => id) };
};
