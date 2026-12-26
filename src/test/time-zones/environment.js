const { TestEnvironment } = require('jest-environment-jsdom');

/** Runs a test file as if the browser were in `timeZone` */
module.exports = class extends TestEnvironment {
  constructor(config, context) {
    const previous = process.env.TZ;
    // Tests get a copy of process.env, so this only works from out here
    process.env.TZ = config.projectConfig.testEnvironmentOptions.timeZone;
    super(config, context);
    this.previousTimeZone = previous;
  }

  async teardown() {
    await super.teardown();
    if (this.previousTimeZone === undefined) delete process.env.TZ;
    else process.env.TZ = this.previousTimeZone;
  }
};
