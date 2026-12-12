/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/PL/2.0/.
 */

// Bug 1948378: remove this exception when the eslint import plugin fully
// supports exports in package.json files
// eslint-disable-next-line import-x/no-unresolved
import { testRule } from "stylelint-test-rule-node";
import stylelint from "stylelint";
import useDesignTokens from "../rules/use-design-tokens.mjs";

let plugin = stylelint.createPlugin(useDesignTokens.ruleName, useDesignTokens);
let {
  ruleName,
  rule: { messages },
} = plugin;

// Config without the secondary option
// This test must run first, as default config's validators need to exist
// before the allowPixelSpacing option is enabled.
testRule({
  plugins: [plugin],
  ruleName,
  config: true,
  fix: false,
  reject: [
    {
      code: ".a { margin: 3px; }",
      message: messages.rejected("3px", ["space"]),
      description: "Space value in px is rejected with default config.",
    },
  ],
});

// Config with secondary option and allowPixelSpacing enabled
testRule({
  plugins: [plugin],
  ruleName,
  config: [true, { allowPixelSpacing: true }],
  fix: false,
  accept: [
    {
      code: ".a { margin: 3px; }",
      description:
        "Using px value for margin is valid when allowPixelSpacing is enabled.",
    },
    {
      code: ".a { inset: 3px; }",
      description:
        "Using px value for inset is valid when allowPixelSpacing is enabled.",
    },
    {
      code: ".a { padding-inline: 3px 5px; }",
      description:
        "Using px values in shorthand property is valid when allowPixelSpacing is enabled.",
    },
    {
      code: ".a { padding: 3px 5px 1px; }",
      description:
        "Using px values in shorthand property is valid when allowPixelSpacing is enabled.",
    },
    {
      code: ".a { padding: 3px 5px 1px 2px; }",
      description:
        "Using px values in shorthand property is valid when allowPixelSpacing is enabled.",
    },
    {
      code: ".a { inset: 50%; }",
      description:
        "Allowed units still valid when allowPixelSpacing is enabled.",
    },
    {
      code: ".a { padding-block-start: var(--space-small); }",
      description: "Tokens are still valid when allowPixelSpacing is enabled.",
    },
    {
      code: ".a { padding-block: var(--space-xsmall) 2px; }",
      description:
        "A px value and a token are still valid in shorthand property when allowPixelSpacing is enabled.",
    },
    {
      code: ".a { padding-block: 2px var(--space-xsmall); }",
      description:
        "A px value and a token are still valid in shorthand property when allowPixelSpacing is enabled.",
    },
    {
      code: ".a { padding-block-end: -7px; }",
      description:
        "A negative px value is valid when allowPixelSpacing is enabled.",
    },
    {
      code: ".a { gap: 20px; }",
      description: "A px value is valid when allowPixelSpacing is enabled.",
    },
    {
      code: ".a { top: 20px; }",
      description: "A px value is valid when allowPixelSpacing is enabled.",
    },
  ],
  reject: [
    {
      code: ".a { border-radius: 3px; }",
      message: messages.rejected("3px", ["border-radius"]),
      description: "Border-radius value in px should use a design token.",
    },
    {
      code: ".a { margin: 12rem; }",
      message: messages.rejected("12rem", ["space"]),
      description: "Space value in rem should use a design token.",
    },
    {
      code: ".a { padding-inline: 3px 12rem; }",
      message: messages.rejected("3px 12rem", ["space"]),
      description:
        "Mixed value rejected because of rem value in shorthand value.",
    },
    {
      code: ".a { padding: 3px 12rem 2px; }",
      message: messages.rejected("3px 12rem 2px", ["space"]),
      description:
        "Mixed value rejected because of rem value with three values.",
    },
    {
      code: ".a { padding: 12rem 3px 2px 6px; }",
      message: messages.rejected("12rem 3px 2px 6px", ["space"]),
      description:
        "Mixed value rejected because of rem value with four values.",
    },
  ],
});

// Config with secondary option and allowPixelSpacing disabled
testRule({
  plugins: [plugin],
  ruleName,
  config: [true, { allowPixelSpacing: false }],
  fix: false,
  accept: [
    {
      code: ".a { margin: var(--space-small); }",
      description: "Tokens are still valid when allowPixelSpacing is disabled.",
    },
  ],
  reject: [
    {
      code: ".a { margin: 3px; }",
      message: messages.rejected("3px", ["space"]),
      description: "Space value in px should use a design token.",
    },
  ],
});

// Test autofix with allowPixelSpacing enabled
testRule({
  plugins: [plugin],
  ruleName,
  config: [true, { allowPixelSpacing: true }],
  fix: true,
  accept: [
    {
      code: ".a { margin: 2px; }",
      description:
        "px value for margin left alone by autofix when allowPixelSpacing is enabled.",
    },
  ],
  reject: [
    {
      code: ".a { margin: 2px 12rem; }",
      message: messages.rejected("2px 12rem", ["space"]),
      unfixable: true,
      description: "Autofix does not autocorrect px value in mixed value.",
    },
    {
      code: ".a { inset: 1rem; }",
      fixed: ".a { inset: var(--size-item-small); }",
      message: messages.rejected(
        "1rem",
        ["space", "size", "icon-size"],
        "var(--size-item-small)"
      ),
      description:
        "Size rem fixes still apply when allowPixelSpacing is enabled.",
    },
    {
      code: ".a { inset: 16px 5rem; }",
      message: messages.rejected("16px 5rem", ["space", "size", "icon-size"]),
      unfixable: true,
      description: "Size px fixes removed when allowPixelSpacing is enabled.",
    },
  ],
});

// Test autofix with allowPixelSpacing disabled
testRule({
  plugins: [plugin],
  ruleName,
  config: [true, { allowPixelSpacing: false }],
  fix: true,
  reject: [
    {
      code: ".a { margin: 2px; }",
      fixed: ".a { margin: var(--space-xxsmall); }",
      message: messages.rejected("2px", ["space"], "var(--space-xxsmall)"),
      description: "Space px fixes apply when allowPixelSpacing is disabled.",
    },
    {
      code: ".a { margin: 2px 8px; }",
      fixed: ".a { margin: var(--space-xxsmall) var(--space-small); }",
      message: messages.rejected(
        "2px 8px",
        ["space"],
        "var(--space-xxsmall) var(--space-small)"
      ),
      description:
        "Space px fixes apply when allowPixelSpacing is disabled in shorthand properties when allowPixelSpacing is disabled.",
    },
  ],
});
