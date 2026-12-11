/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import stylelint from "stylelint";
import { namespace } from "../helpers.mjs";

const {
  utils: { report, ruleMessages, validateOptions },
} = stylelint;

const ruleName = namespace("no-uncommented-important");

const messages = ruleMessages(ruleName, {
  rejected: prop =>
    `Unexpected "!important" on "${prop}" without a comment. Say why it is ` +
    "needed in a comment right before the declaration or at the end of its line.",
});

const meta = {
  url: "https://firefox-source-docs.mozilla.org/code-quality/lint/linters/stylelint-plugin-mozilla/rules/no-uncommented-important.html",
  fixable: false,
};

function isDisableComment(node) {
  return node?.type == "comment" && /^stylelint-/.test(node.text.trim());
}

function isExplanation(node) {
  if (node?.type != "comment") {
    return false;
  }
  if (isDisableComment(node)) {
    return /\s--\s*\S/.test(node.text);
  }
  return !!node.text.trim().length;
}

// Skips the disable comments and the run of !important declarations between
// a declaration and the comment that explains it.
function precedingComment(node) {
  let prev = node.prev();
  while (
    (isDisableComment(prev) && !isExplanation(prev)) ||
    (prev?.type == "decl" && prev.important)
  ) {
    prev = prev.prev();
  }
  return isTrailing(prev) ? null : prev;
}

function isTrailing(node) {
  return node?.prev() && !node.raws.before?.includes("\n");
}

function trailingComment(node) {
  let next = node.next();
  return next?.type == "comment" && isTrailing(next) ? next : null;
}

function hasExplanation(decl) {
  return (
    /\/\*[\s\S]*\S[\s\S]*\*\//.test(decl.raws.important ?? "") ||
    isExplanation(precedingComment(decl)) ||
    isExplanation(trailingComment(decl))
  );
}

const ruleFunction = primaryOption => {
  return (root, result) => {
    const validOptions = validateOptions(result, ruleName, {
      actual: primaryOption,
      possible: [true],
    });

    if (!validOptions) {
      return;
    }

    root.walkDecls(decl => {
      if (decl.important && !hasExplanation(decl)) {
        report({
          message: messages.rejected(decl.prop),
          node: decl,
          result,
          ruleName,
        });
      }
    });
  };
};

ruleFunction.ruleName = ruleName;
ruleFunction.messages = messages;
ruleFunction.meta = meta;

export default ruleFunction;
