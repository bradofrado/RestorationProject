import { createTRPCRouter } from '~/server/api/trpc';
import { homeRouter } from '~/server/api/routers/home';
import { pageRouter } from './routers/page';
import { timelineRouter } from './routers/timeline';
import { imageRouter } from './routers/image';
import { essayPeopleRouter } from './routers/essay-people';
import { feedbackRouter } from './routers/feedback';
import { historyRouter } from './routers/history';
import { peopleRouter } from './routers/people';
import { suggestionsRouter } from './routers/suggestions';

/**
 * This is the primary router for your server.
 *
 * All routers added in /api/routers should be manually added here.
 */
export const appRouter = createTRPCRouter({
  home: homeRouter,
  page: pageRouter,
  essayPeople: essayPeopleRouter,
  timeline: timelineRouter,
  image: imageRouter,
  history: historyRouter,
  people: peopleRouter,
  suggestions: suggestionsRouter,
  feedback: feedbackRouter,
});

// export type definition of API
export type AppRouter = typeof appRouter;
