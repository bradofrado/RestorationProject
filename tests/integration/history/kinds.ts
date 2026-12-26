import { type EntityType } from '~/server/change-copies';
import { editAsClaude } from '../fixtures/changes';
import { createDocument, seedEssay } from '../fixtures/essays';
import { midnightInUtah, seedEvent, seedTopic } from '../fixtures/events';
import { as } from '../support/client';

const { timeline, page } = as('edit');

const newEvent = {
  date: '1829-04-07',
  endDate: '1829-06-01',
  text: 'Oliver Cowdery starts writing',
  links: [{ link: 'https://example.com/source', note: 'Page 4' }],
  subcategory: 'Scribes',
  x: 0.25,
  y: 0.5,
  mapImage: 'north-eastern-us',
};
const details = { title: 'New', description: 'About it', url: 'new' };

interface Kind {
  name: string;
  /** Adds what the change needs, and returns the change */
  prepare: () => Promise<() => Promise<unknown>>;
  type: EntityType;
  op: 'create' | 'update' | 'delete';
  action: string;
  summary: string;
}

/** Every kind of change to an event, topic or essay that is recorded */
export const KINDS: Kind[] = [
  {
    name: 'adding an event',
    prepare: async () => {
      const { id } = await seedTopic();
      return () =>
        timeline.createTimeline.mutate({ ...newEvent, topicIds: [id] });
    },
    type: 'event',
    op: 'create',
    action: 'event.create',
    summary: 'added the event “Oliver Cowdery starts writing”',
  },
  {
    name: 'changing every field of an event',
    prepare: async () => {
      const from = await seedTopic();
      const to = await seedTopic({ name: 'Plates' });
      const { id } = await seedEvent({
        topicIds: [from.id],
        // Holds a more exact day than it shows
        date: midnightInUtah('1827-09-22'),
        type: 'ESTIMATE_MONTH',
        // From before links had notes
        links: 'https://example.com/a,https://example.com/b',
      });
      return () =>
        timeline.updateTimeline.mutate({
          ...newEvent,
          id,
          version: 0,
          topicIds: [to.id],
        });
    },
    type: 'event',
    op: 'update',
    action: 'event.update',
    summary: 'changed the event “Oliver Cowdery starts writing”',
  },
  {
    name: 'emptying an event',
    prepare: async () => {
      const topic = await seedTopic();
      const { id } = await seedEvent({
        topicIds: [topic.id],
        endDate: midnightInUtah('1827-09-23'),
        subcategory: 'Plates',
        x: 0.1,
        y: 0.2,
        mapImage: 'north-eastern-us',
      });
      return () =>
        timeline.updateTimeline.mutate({
          id,
          version: 0,
          date: null,
          endDate: null,
          subcategory: null,
          links: [],
          x: null,
          y: null,
          mapImage: null,
          topicIds: [],
        });
    },
    type: 'event',
    op: 'update',
    action: 'event.update',
    summary: 'changed the event “Joseph obtains the plates”',
  },
  {
    name: 'deleting an event',
    prepare: async () => {
      const { id } = await seedEvent();
      return () => timeline.deleteTimeline.mutate(id);
    },
    type: 'event',
    op: 'delete',
    action: 'event.delete',
    summary: 'deleted the event “Joseph obtains the plates”',
  },
  {
    name: 'adding a topic',
    prepare: async () => {
      const { id: pageId } = await seedEssay();
      return () =>
        timeline.createCategory.mutate({
          name: 'Witnesses',
          pageId,
          color: '#123456',
        });
    },
    type: 'topic',
    op: 'create',
    action: 'topic.create',
    summary: 'added the topic “Witnesses”',
  },
  {
    name: 'changing a topic',
    prepare: async () => {
      const { id: pageId } = await seedEssay();
      const { id } = await seedTopic({ pageId });
      return () =>
        timeline.updateCategory.mutate({
          id,
          version: 0,
          name: 'Witnesses',
          pageId: null,
          color: '#123456',
        });
    },
    type: 'topic',
    op: 'update',
    action: 'topic.update',
    summary: 'changed the topic “Witnesses”',
  },
  {
    name: 'deleting a topic',
    prepare: async () => {
      const { id } = await seedTopic();
      return () => timeline.deleteCategory.mutate({ id, isDeleted: true });
    },
    type: 'topic',
    op: 'delete',
    action: 'topic.delete',
    summary: 'deleted the topic “Translation”',
  },
  {
    name: 'bringing back a topic',
    prepare: async () => {
      const { id } = await seedTopic({ isDeleted: true });
      return () => timeline.deleteCategory.mutate({ id, isDeleted: false });
    },
    type: 'topic',
    op: 'update',
    action: 'topic.restore',
    summary: 'brought back the topic “Translation”',
  },
  {
    name: 'creating an essay',
    prepare: () => Promise.resolve(() => page.createEssay.mutate(details)),
    type: 'essayDetails',
    op: 'create',
    action: 'essay.create',
    summary: 'added the essay “New”',
  },
  {
    name: 'changing the details of an essay',
    prepare: async () => {
      const { id: pageId } = await seedEssay();
      return () => page.updateEssayDetails.mutate({ pageId, details });
    },
    type: 'essayDetails',
    op: 'update',
    action: 'essay.details',
    summary: 'changed the title, description and address of the essay “New”',
  },
  {
    name: 'deleting an essay',
    prepare: async () => {
      const { id } = await seedEssay();
      return () => page.deletePage.mutate(id);
    },
    type: 'essayDetails',
    op: 'delete',
    action: 'essay.delete',
    summary: 'deleted the essay “Seer stones”',
  },
  {
    name: 'an edit of a draft by Claude',
    prepare: async () => {
      const { id } = await seedEssay();
      return () => editAsClaude(id, 0, 'By Claude');
    },
    type: 'essayDraft',
    op: 'update',
    action: 'essay.edit',
    summary: 'edited the draft of the essay “Seer stones”',
  },
];

/** These are recorded, but cannot be undone */
export const PUBLISHING: Kind[] = [
  {
    name: 'publishing an essay',
    prepare: async () => {
      const { id: pageId } = await seedEssay();
      return () => page.publishEssay.mutate({ pageId, revision: 0 });
    },
    type: 'essayPublished',
    op: 'update',
    action: 'essay.publish',
    summary: 'published the essay “Seer stones”',
  },
  {
    name: 'unpublishing an essay',
    prepare: async () => {
      const { id } = await seedEssay({ published: createDocument('Live') });
      return () => page.unpublishEssay.mutate(id);
    },
    type: 'essayPublished',
    op: 'update',
    action: 'essay.unpublish',
    summary: 'unpublished the essay “Seer stones”',
  },
];
