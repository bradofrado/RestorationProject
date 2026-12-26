import { describeError, getErrorCode } from '../essay-editor/describe-error';

/** The services explain what is wrong with a change to an event or topic */
export const describeEditError = (error: unknown) => {
  switch (getErrorCode(error)) {
    case 'BAD_REQUEST':
    case 'NOT_FOUND':
    case 'CONFLICT':
      return `Not saved. ${(error as Error).message}.`;
    default:
      return `Not saved. ${describeError(error)}.`;
  }
};
