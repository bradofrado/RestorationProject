import { isTypoFix } from '~/utils/typo-fix';

describe('isTypoFix', () => {
  it.each([
    ['Joseph obtians the plates', 'Joseph obtains the plates'],
    ['Emma recieved a letter', 'Emma received a letter'],
    ['teh palte', 'the plate'],
    ['joseph smith, prays', 'Joseph Smith prays.'],
    ['They went to gether', 'They went together'],
    ['He saw the the plates', 'He saw the plates'],
    ['Joseph went to hill', 'Joseph went to the hill'],
    ['He didnt go', 'He didn’t go'],
    ['He did nto go', 'He did not go'],
    ['Same text', 'Same text'],
  ])('is one: %s → %s', (before, after) => {
    expect(isTypoFix(before, after)).toBe(true);
  });

  it.each([
    ['Joseph obtains the plates', 'Joseph receives the plates'],
    ['In 1830 he prays', 'In 1831 he prays'],
    ['It weighed 1.5 pounds', 'It weighed 15 pounds'],
    ['There were 1 2 men', 'There were 12 men'],
    ['He did go', 'He did not go'],
    ['He did go', "He didn't go"],
    ['He can go', "He can't go"],
    ['He is now there', 'He is not there'],
    ['He saw it', 'She saw it'],
    ['His father came', 'His mother came'],
    ['In June they left', 'In July they left'],
    ['He saw the plates', 'He saw the gold plates'],
    ['Emma says he prayed', 'He prayed'],
    ['Joseph prays', ''],
  ])('is not one: %s → %s', (before, after) => {
    expect(isTypoFix(before, after)).toBe(false);
  });
});
