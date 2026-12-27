export const getPageUrl = (url: string) => {
  return `/essays/${url}`;
};

/** The timeline, opened at one event */
export const getEventUrl = (id: number) => `/timeline?event=${id}`;
