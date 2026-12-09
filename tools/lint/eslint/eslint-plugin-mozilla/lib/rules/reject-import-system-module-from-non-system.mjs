/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

export default {
  meta: {
    docs: {
      url: "https://source.firefox.dev/docs/code-quality/lint/linters/eslint-plugin-mozilla/rules/reject-import-system-module-from-non-system.html",
    },
    messages: {
      rejectStaticImportSystemModuleFromNonSystem:
        "System modules (*.sys.mjs) can be imported with static import declaration only from system modules.",
    },
    schema: [],
    type: "problem",
  },

  create(context) {
    return {
      ImportDeclaration(node) {
        if (!node.source.value.endsWith(".sys.mjs")) {
          return;
        }

        context.report({
          node,
          messageId: "rejectStaticImportSystemModuleFromNonSystem",
        });
      },
    };
  },
};
