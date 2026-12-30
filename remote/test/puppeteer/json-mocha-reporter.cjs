const mocha = require('mocha');

const constants = mocha.Runner.constants;

/*

This is a copy of
https://github.com/mochajs/mocha/blob/master/lib/reporters/json-stream.js
with more event hooks. mocha does not support extending reporters or using
multiple reporters so a custom reporter is needed and it must be local
to the project.

*/

class JSONExtra extends mocha.reporters.JSON {
  constructor(runner, options) {
    super(runner, options);

    runner.once(constants.EVENT_RUN_BEGIN, () => {
      writeEvent(['start', {total: runner.total}]);
    });

    runner.on(constants.EVENT_TEST_PASS, test => {
      writeEvent(['pass', clean(test)]);
    });

    runner.on(constants.EVENT_TEST_FAIL, (test, err) => {
      test = clean(test);
      test.err = err.message;
      test.stack = err.stack || null;
      writeEvent(['fail', test]);
    });

    runner.once(constants.EVENT_RUN_END, () => {
      writeEvent(['end', this.stats]);
    });

    runner.on(constants.EVENT_TEST_BEGIN, test => {
      writeEvent(['test-start', clean(test)]);
    });

    runner.on(constants.EVENT_TEST_PENDING, test => {
      writeEvent(['pending', clean(test)]);
    });
  }
}

function writeEvent(event) {
  process.stdout.write(JSON.stringify(event) + '\n');
}

/**
 * Returns an object literal representation of `test`
 * free of cyclic properties, etc.
 *
 * @private
 * @param {Object} test - Instance used as data source.
 * @return {Object} object containing pared-down test instance data
 */
function clean(test) {
  return {
    title: test.title,
    fullTitle: test.fullTitle(),
    file: test.file,
    duration: test.duration,
    currentRetry: test.currentRetry(),
  };
}

module.exports = JSONExtra;
