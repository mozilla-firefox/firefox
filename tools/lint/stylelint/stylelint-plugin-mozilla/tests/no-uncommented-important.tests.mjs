/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

// Bug 1948378: remove this exception when the eslint import plugin fully
// supports exports in package.json files
// eslint-disable-next-line import-x/no-unresolved
import { testRule } from "stylelint-test-rule-node";
import stylelint from "stylelint";
import noUncommentedImportant from "../rules/no-uncommented-important.mjs";

let plugin = stylelint.createPlugin(
  noUncommentedImportant.ruleName,
  noUncommentedImportant
);
let {
  ruleName,
  rule: { messages },
} = plugin;

testRule({
  plugins: [plugin],
  ruleName,
  config: [true],
  fix: false,
  accept: [
    {
      code: ".a { display: none; }",
      description: "A declaration without !important.",
    },
    {
      code: `.a {
  /* Beats the inline style set by the widget. */
  display: none !important;
}`,
      description: "A comment on the line before the declaration.",
    },
    {
      code: ".a {\n  display: none !important; /* Beats the inline style. */\n}",
      description: "A comment at the end of the declaration's line.",
    },
    {
      code: ".a { display: none !important /* Beats the inline style. */; }",
      description: "A comment inside the declaration before the semicolon.",
    },
    {
      code: `.a {
  /* Beats the inline style set by the widget. */
  /* stylelint-disable-next-line declaration-property-value-no-unknown */
  display: none !important;
}`,
      description: "A disable comment between the comment and the declaration.",
    },
    {
      code: `.a {
  /* stylelint-disable-next-line declaration-property-value-no-unknown -- Beats the inline style. */
  display: none !important;
}`,
      description: "A disable comment with a description.",
    },
    {
      code: `.a {
  /* Override the native button metrics. */
  min-height: 0 !important;
  height: auto !important;
  padding: 0 !important;
}`,
      description:
        "One comment covers the run of !important declarations below it.",
    },
  ],
  reject: [
    {
      code: ".a { display: none !important; }",
      message: messages.rejected("display"),
      description: "!important without a comment.",
    },
    {
      code: `/* Toolbar buttons */
.a {
  display: none !important;
}`,
      message: messages.rejected("display"),
      description: "A comment before the enclosing rule does not count.",
    },
    {
      code: `.a {
  color: red; /* Matches the error state. */
  display: none !important;
}`,
      message: messages.rejected("display"),
      description:
        "A trailing comment on the previous declaration does not count.",
    },
    {
      code: `.a {
  /* stylelint-disable-next-line declaration-property-value-no-unknown */
  display: none !important;
}`,
      message: messages.rejected("display"),
      description: "A disable comment without a description does not count.",
    },
    {
      code: ".a { display: none !important /**/; }",
      message: messages.rejected("display"),
      description: "An empty comment does not count.",
    },
    {
      code: `.a {
  /* Sets the size. */
  width: 10px;
  height: 10px !important;
}`,
      message: messages.rejected("height"),
      description: "The run ends at a declaration without !important.",
    },
  ],
});
