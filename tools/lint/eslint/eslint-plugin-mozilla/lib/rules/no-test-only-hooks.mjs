/**
 * @file Reject names that mark a test-only hook in production code.
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

// `testOnly` and `forTest` start a name, as in `testOnlyFlush` or
// `_forTesting`, while `TestOnly` and `ForTest` sit on a camel-case boundary,
// as in `isTestOnly` or `runNowForTesting`. Words such as `latestOnly` and
// `beforeTest` don't match.
const TEST_ONLY_NAME = /^_*(?:testOnly|forTest)|TestOnly|ForTest/;

export default {
  meta: {
    docs: {
      url: "https://source.firefox.dev/docs/code-quality/lint/linters/eslint-plugin-mozilla/rules/no-test-only-hooks.html",
    },
    messages: {
      testHook:
        "`{{name}}` looks like a test-only hook. Stub what production code calls with sinon, make tunable numbers prefs, or test through public code paths instead.",
    },
    schema: [],
    type: "suggestion",
  },

  create(context) {
    function check(node) {
      if (TEST_ONLY_NAME.test(node.name)) {
        context.report({
          node,
          messageId: "testHook",
          data: { name: node.name },
        });
      }
    }

    return {
      Identifier: check,
      PrivateIdentifier: check,
    };
  },
};
