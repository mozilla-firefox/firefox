/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Asks a chat model what the smart actions toolbar could suggest for the page
 * shown in a Smart Window.
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

/**
 * @typedef {object} Suggestion
 * @property {string} type - What kind of action it is, like chat.
 * @property {string} label - Button text.
 * @property {string} [detail] - Extra input for types that need more than
 *   the label, like a monitor condition.
 */

const lazy = XPCOMUtils.declareLazy({
  AuthProvider:
    "moz-src:///browser/components/aiwindow/models/AuthProvider.sys.mjs",
  buildConversation:
    "moz-src:///browser/components/aiwindow/models/PromptLoader.sys.mjs",
  getLocalIsoTime:
    "moz-src:///browser/components/aiwindow/models/ChatUtils.sys.mjs",
  JsonSchema: "resource://gre/modules/JsonSchema.sys.mjs",
  makeJSONSchemaBlob:
    "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  MODEL_FEATURES: "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  parseAndExtractJSON:
    "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  renderPrompt: "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  sanitizeUntrustedContent:
    "moz-src:///browser/components/aiwindow/models/ChatUtils.sys.mjs",
  suggestionValidator: () => new lazy.JsonSchema.Validator(SUGGESTION_SCHEMA),
});

/**
 * One suggestion the model answers with, which runs only as one of the types
 * the toolbar can show.
 */
const SUGGESTION_SCHEMA = {
  type: "object",
  properties: {
    type: { type: "string" },
    label: { type: "string" },
    detail: { type: "string" },
  },
  required: ["type", "label"],
};

/**
 * Reads the selected prompt placeholders in order. The |N suffix passes a
 * limit to the reader. Empty values omit their optional sections.
 *
 * @type {Record<
 *   string,
 *   (
 *     tab: MozTabbrowserTab,
 *     limit: number | undefined,
 *     readPage: (sufficientLength?: number) => Promise<?object>
 *   ) => string | number | Promise<string>
 * >}
 */
const PROMPT_VALUES = {
  // Reading page text waits for load before the title is read.
  page_text: async (tab, limit, readPage) =>
    (await readPage(limit))?.text.slice(0, limit) ?? "",
  page_anchors: async (tab, limit, readPage) => {
    const page = tab.linkedBrowser.currentURI.specIgnoringRef;
    const anchors = new Set();
    for (const href of (await readPage())?.links ?? []) {
      const url = URL.parse(href);
      if (url?.hash.length > 1 && url.href.slice(0, -url.hash.length) == page) {
        anchors.add(url.hash);
      }
    }
    return [...anchors].slice(0, limit).join("\n");
  },
  title: tab => lazy.sanitizeUntrustedContent(tab.label),
  url: tab => tab.linkedBrowser.currentURI.specIgnoringRef,
  open_tabs: (tab, limit) =>
    tab.documentGlobal.gBrowser.tabs
      .filter(other => {
        const uri = other.linkedBrowser.currentURI;
        return other != tab && (uri.schemeIs("http") || uri.schemeIs("https"));
      })
      .sort((a, b) => b.lastAccessed - a.lastAccessed)
      .slice(0, limit)
      .map(other => `- ${lazy.sanitizeUntrustedContent(other.label)}`)
      .join("\n"),
  locale: () => Services.locale.appLocale,
  // The local date, like the chat's.
  date: () => lazy.getLocalIsoTime()?.slice(0, 10) ?? "",
};

/**
 * Fills in a prompt template for the page shown in a tab and asks the
 * selected chat model for suggestions.
 *
 * @param {MozTabbrowserTab} tab - The tab the page is in, read throughout
 *   even if another is selected meanwhile.
 * @param {string} prompt - The template, with placeholders PROMPT_VALUES
 *   reads.
 * @param {string[]} types - Types of suggestion the toolbar can show.
 * @param {number} count - How many to ask for, as {n}.
 * @param {AbortSignal} signal
 * @returns {Promise<Suggestion[]>}
 */
export async function generateFromPrompt(tab, prompt, types, count, signal) {
  // Limit of each placeholder the prompt uses, if it has one.
  const used = new Map();
  const template = prompt.replace(
    /\{(#?)(\w+)(?:\|(\d+))?\}/g,
    (_match, section, key, limit) => {
      used.set(key, limit ? Number(limit) : used.get(key));
      return `{${section}${key}}`;
    }
  );
  let extraction;
  const readPage = sufficientLength =>
    (extraction ??= tab.linkedBrowser.browsingContext.currentWindowGlobal
      ?.getActor("PageExtractor")
      .getText({
        sufficientLength,
        cleanWhitespace: true,
        removeBoilerplate: true,
        useSimpleText: true,
      }));
  const values = { n: count };
  for (const [key, read] of Object.entries(PROMPT_VALUES)) {
    if (used.has(key)) {
      values[key] = await read(tab, used.get(key), readPage);
    }
  }
  signal.throwIfAborted();
  // TODO: Bug 2092649 - proper prompt feature instead of pref and chat model
  const conversation = await lazy.buildConversation(lazy.MODEL_FEATURES.CHAT);
  conversation.addUserMessage(lazy.renderPrompt(template, values));
  const result = await conversation.run({
    token: await lazy.AuthProvider.getToken(),
    signal,
    inferenceParams: {
      response_format: lazy.makeJSONSchemaBlob("SmartActions", {
        type: "object",
        properties: {
          actions: {
            type: "array",
            items: {
              ...SUGGESTION_SCHEMA,
              properties: {
                ...SUGGESTION_SCHEMA.properties,
                type: { type: "string", enum: types },
              },
            },
          },
        },
        required: ["actions"],
      }),
    },
  });
  const actions = lazy.parseAndExtractJSON(result, {})?.actions;
  return Array.isArray(actions)
    ? actions.filter(
        action =>
          lazy.suggestionValidator.validate(action).valid &&
          types.includes(action.type) &&
          action.label.trim()
      )
    : [];
}
