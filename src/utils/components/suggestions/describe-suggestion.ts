const VERBS: [done: string, suggested: string][] = [
  ['added', 'adding'],
  ['changed', 'changing'],
  ['deleted', 'deleting'],
  ['brought back', 'bringing back'],
];

/**
 * To read after a name. The summary of a change says what was done, such as
 * "added the event", but a suggestion has not been done until it is approved.
 */
export const describeSuggestion = (summary: string) => {
  const verb = VERBS.find(([done]) => summary.startsWith(`${done} `));
  return verb
    ? `suggested ${verb[1]}${summary.slice(verb[0].length)}`
    : summary;
};
