/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * The kinds of page the smart actions toolbar offers Smart Window features
 * for, and the facts each reads from what the page declares.
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

/**
 * @import { PageInfo } from "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsPageInfo.sys.mjs"
 * @import { StructuredMetadataReader } from "moz-src:///toolkit/components/pageextractor/StructuredMetadataReader.sys.mjs"
 */

// Lazy, since the page info reads the kinds.
const lazy = XPCOMUtils.declareLazy({
  stepsAnchor:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsPageInfo.sys.mjs",
});

/**
 * @typedef {object} Kind
 * @property {(
 *   reader: StructuredMetadataReader,
 *   item: object,
 *   page: string
 * ) => object} [facts] - What the page declares about that item, checked
 *   and parsed.
 * @property {string} [jump] - Fluent id of jumping to its steps.
 * @property {(info: PageInfo) => ?[string, string, object?]} [smartPage] -
 *   Fluent IDs for the label and focus, followed by their shared arguments.
 * @property {string[]} types - Types of the one item a page of the kind is
 *   about.
 * @property {(info: PageInfo) => ?[string, string, object?]} [watch] -
 *   Fluent IDs for the label and condition, followed by their shared arguments.
 */

/**
 * Prefer the most specific kind with a single top-level item. A page can
 * describe the same item under several types.
 *
 * Each action needs a fact the page declares and has to do what a chat can't.
 * Check five or more real pages before adding a kind, and leave out what the
 * model suggests anyway.
 *
 * @type {Record<string, Kind>}
 */
export const KINDS = {
  recipe: {
    types: ["Recipe"],
    facts: (reader, recipe, page) => ({
      // Jumping to the first ingredient finds the recipe when its steps have
      // no anchor, and does nothing when the page doesn't show the text.
      steps:
        lazy.stepsAnchor(reader, recipe.recipeInstructions, page) ??
        reader.text(recipe.recipeIngredient),
    }),
    jump: "smart-actions-jump-recipe",
    smartPage: () => [
      "smart-actions-smart-page-recipe",
      "smart-actions-smart-page-recipe-focus",
    ],
  },
  live: {
    types: ["LiveBlogPosting"],
    watch: () => [
      "smart-actions-watch-live",
      "smart-actions-watch-live-condition",
    ],
  },
};
