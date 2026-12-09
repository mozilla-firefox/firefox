/**
 * @file Reject calls into Ci.nsIScriptableUnicodeConverter. We're phasing this out in
 * favour of TextEncoder or TextDecoder.
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

function isIdentifier(node, id) {
  return node && node.type === "Identifier" && node.name === id;
}

export default {
  meta: {
    docs: {
      url: "https://source.firefox.dev/docs/code-quality/lint/linters/eslint-plugin-mozilla/rules/reject-scriptableunicodeconverter.html",
    },
    messages: {
      rejectScriptableUnicodeConverter:
        "Ci.nsIScriptableUnicodeConverter is deprecated. You should use TextEncoder or TextDecoder instead.",
    },
    schema: [],
    type: "problem",
  },

  create(context) {
    return {
      MemberExpression(node) {
        if (
          isIdentifier(node.object, "Ci") &&
          isIdentifier(node.property, "nsIScriptableUnicodeConverter")
        ) {
          context.report({
            node,
            messageId: "rejectScriptableUnicodeConverter",
          });
        }
      },
    };
  },
};
