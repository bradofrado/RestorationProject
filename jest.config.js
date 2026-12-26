const nextJest = require('next/jest');

const createJestConfig = nextJest({
  dir: './',
});

const createConfig = createJestConfig({
  // The root of your source code, typically /src
  // `<rootDir>` is a token Jest substitutes
  roots: ['<rootDir>/src'],
  preset: 'ts-jest',

  // Jest transformations -- this adds support for TypeScript
  // using ts-jest
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { babelConfig: true }],
  },
  moduleDirectories: ['node_modules', '<rootDir>'],
  // Runs special logic, such as cleaning up components
  // when using React Testing Library and adds special
  // extended assertions to Jest
  setupFilesAfterEnv: ['<rootDir>/src/test/setup.ts'],

  // Module file extensions for importing
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json', 'node'],
  testEnvironment: 'jsdom',
  moduleNameMapper: {
    '^~/(.*)$': '<rootDir>/src/$1',
    // Without this, user-event and react use two copies and miss act()
    '^@testing-library/dom$': '<rootDir>/node_modules/@testing-library/dom',
    // This one can only be imported, and Jest requires packages
    '^@handlewithcare/prosemirror-inputrules$':
      '<rootDir>/node_modules/@handlewithcare/prosemirror-inputrules/dist/index.js',
  },
  testTimeout: 15000,
});

module.exports = async () => ({
  ...(await createConfig()),
  // The essay editor's packages only ship as ES modules, which Jest cannot run
  transformIgnorePatterns: [],
});
