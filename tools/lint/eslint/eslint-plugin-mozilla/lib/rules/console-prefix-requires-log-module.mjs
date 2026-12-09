/**
 * @file Disallow a console created with console.createInstance with a
 * prefix and no logModule, as naming its MOZ_LOG module with the prefix alone
 * is deprecated.
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import helpers from "../helpers.mjs";

function getObjectLiteralPropertyValue(objectLiteral, name) {
  return objectLiteral.properties.findLast(
    property =>
      property.type == "Property" &&
      !property.computed &&
      (property.key.name ?? property.key.value) == name
  )?.value;
}

export default {
  meta: {
    docs: {
      url: "https://firefox-source-docs.mozilla.org/code-quality/lint/linters/eslint-plugin-mozilla/rules/console-prefix-requires-log-module.html",
    },
    messages: {
      prefixWithoutLogModule:
        'Naming the MOZ_LOG module of the console with its prefix alone is deprecated, and only kept for compatibility: give a logModule too. Use "console" if the console needs no module of its own.',
    },
    schema: [],
    type: "suggestion",
  },

  create(context) {
    return {
      CallExpression(node) {
        if (!helpers.isConsoleCreateInstanceCall(node)) {
          return;
        }

        let [options] = node.arguments;
        // Without options, the console logs to the "console" module without prefix.
        if (!options) {
          return;
        }

        // Already reported by valid-log-module.
        if (options.type != "ObjectExpression") {
          return;
        }

        // Already reported by valid-log-module.
        if (
          options.properties.some(property => property.type == "SpreadElement")
        ) {
          return;
        }

        // Already reported by valid-log-module.
        if (options.properties.some(property => property.computed)) {
          return;
        }

        // The logModule is given, so the prefix is not the module name.
        if (getObjectLiteralPropertyValue(options, "logModule")) {
          return;
        }

        let prefix = getObjectLiteralPropertyValue(options, "prefix");
        if (prefix) {
          context.report({ node: prefix, messageId: "prefixWithoutLogModule" });
        }
      },
    };
  },
};
