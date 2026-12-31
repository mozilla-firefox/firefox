/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Asks a model for suggested actions and caches each window's requests by page.
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import {
  formatPrice,
  PAGE_KINDS,
} from "moz-src:///browser/components/aiwindow/ui/modules/PageFacts.sys.mjs";
import { readStructuredMetadata } from "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsPageInfo.sys.mjs";

/**
 * @import { PageInfo } from "moz-src:///browser/components/aiwindow/ui/modules/PageFacts.sys.mjs"
 * @import { StructuredMetadata } from "moz-src:///toolkit/components/pageextractor/PageExtractor.d.ts"
 * @import { TokenUsage } from "moz-src:///browser/components/aiwindow/ui/modules/ChatConversation.sys.mjs"
 */

/**
 * @typedef {object} Suggestion
 * @property {string} type - What kind of action it is, like chat.
 * @property {string} label - Button text.
 * @property {string} [detail] - Extra input for types that need more than
 *   the label, like a monitor condition.
 */

/**
 * @typedef {object} SuggestionRequest
 * @property {?string} [answer] - The model's answer as it came, with any
 *   suggestions that were dropped.
 * @property {number} [answered] - How many suggestions that had, if it could
 *   be read.
 * @property {number} [durationMs] - How long reading the page and asking
 *   took.
 * @property {string} [error] - Why the request failed.
 * @property {string} [flowId] - Joins the request to its
 *   firefox_ai_runtime engine_run telemetry.
 * @property {boolean} loading - Whether it's still waiting to be sent or for
 *   the answer.
 * @property {?string} [model] - The model asked.
 * @property {?string} [pageKind] - The page's kind when asked, if known.
 * @property {string} [promptVersion] - The prompt's params version, if any.
 * @property {SentPrompt} [sent] - What the model was sent, page content
 *   included.
 * @property {?("error_page"|"rate_limited"|"sensitive")} [skipped] - Why the
 *   model wasn't asked.
 * @property {"page_info"|"prompt"|"engine"|"token"|"model"} [step] - The last
 *   step it got to.
 * @property {Suggestion[]} [suggestions] - The answer.
 * @property {string[]} [types] - The action types the model could suggest
 *   when asked.
 * @property {?TokenUsage} [usage] - The tokens it took, if the model said.
 * @property {number} [windowId] - The document it's about.
 */

/**
 * @typedef {object} SentPrompt
 * @property {object} parameters - The inference parameters, with the
 *   answer's JSON schema.
 * @property {string} template - The prompt without its placeholders' limits,
 *   which renderPrompt fills in from values.
 * @property {Record<string, string | number | boolean>} values - What each
 *   placeholder was filled in with.
 */

const lazy = XPCOMUtils.declareLazy({
  AuthProvider:
    "moz-src:///browser/components/aiwindow/models/AuthProvider.sys.mjs",
  buildConversation:
    "moz-src:///browser/components/aiwindow/models/PromptLoader.sys.mjs",
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  getLocalIsoTime:
    "moz-src:///browser/components/aiwindow/models/ChatUtils.sys.mjs",
  isGenerationRateLimited:
    "moz-src:///browser/components/aiwindow/models/ConversationSuggestions.sys.mjs",
  JsonSchema: "resource://gre/modules/JsonSchema.sys.mjs",
  makeJSONSchemaBlob:
    "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  MODEL_FEATURES: "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  parseAndExtractJSON:
    "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  renderPrompt: "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  sanitizeUntrustedContent:
    "moz-src:///browser/components/aiwindow/models/ChatUtils.sys.mjs",
  SensitiveInfoDetector:
    "moz-src:///browser/components/aiwindow/models/memories/SensitiveInfoDetector.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  waitAfterRateLimit:
    "moz-src:///browser/components/aiwindow/models/ConversationSuggestions.sys.mjs",
  sensitiveInfoDetector: () => new lazy.SensitiveInfoDetector(),
  suggestionValidator: () => new lazy.JsonSchema.Validator(SUGGESTION_SCHEMA),
  maxLabelLength: {
    pref: "browser.smartwindow.actionsToolbar.maxLabelLength",
  },
  metadataListLength: {
    pref: "browser.smartwindow.actionsToolbar.metadataListLength",
  },
  metadataTextLength: {
    pref: "browser.smartwindow.actionsToolbar.metadataTextLength",
  },
});

/**
 * Item types about the site rather than the page, sent after the page's own.
 */
const SITE_TYPES = new Set([
  "BreadcrumbList",
  "ImageObject",
  "Organization",
  "Person",
  "SiteNavigationElement",
  "WebPage",
  "WebSite",
]);

/**
 * Meta tags naming images, addresses, apps or crawlers.
 */
const SKIPPED_META_TAGS =
  /^(?:robots|viewport)$|image|url$|^og:locale|^twitter:(?:app|card|creator|dnt|site)|:(?:height|width)$/;

/**
 * Item properties that point elsewhere or quote other people rather than say
 * what the page offers.
 */
const SKIPPED_PROPERTIES = new Set([
  "@context",
  "@id",
  "image",
  "isPartOf",
  "logo",
  "mainEntityOfPage",
  "potentialAction",
  "publisher",
  "review",
  "sameAs",
  "thumbnailUrl",
]);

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
 * @param {any} value - Part of an item a page declares.
 * @returns {any} The value without SKIPPED_PROPERTIES, cutting long text and
 *   lists short.
 */
function shortened(value) {
  if (typeof value == "string") {
    return value.length > lazy.metadataTextLength
      ? `${value.slice(0, lazy.metadataTextLength)}…`
      : value;
  }
  if (Array.isArray(value)) {
    const kept = value.slice(0, lazy.metadataListLength).map(shortened);
    const more = value.length - kept.length;
    return more ? [...kept, `+${more} more`] : kept;
  }
  if (value && typeof value == "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !SKIPPED_PROPERTIES.has(key))
        .map(([key, item]) => [key, shortened(item)])
    );
  }
  return value;
}

/**
 * @param {StructuredMetadata} metadata
 * @param {string[]} [first] - Types of the item the page is about, sent first.
 * @returns {string[]} A line for each item and meta tag worth sending, the
 *   page's own items first, so one large block can't crowd out the rest.
 */
function metadataLines(metadata, first = []) {
  const items = metadata.jsonLd
    .flat()
    .flatMap(block => [block?.["@graph"] ?? block].flat())
    .filter(item => item && typeof item == "object");
  const types = item => [item["@type"]].flat();
  const aboutSite = item => types(item).every(type => SITE_TYPES.has(type));
  const main = item => types(item).some(type => first.includes(type));
  const seen = new Set([metadata.title]);
  return [
    ...[
      ...items.filter(main),
      ...items.filter(item => !main(item) && !aboutSite(item)),
      ...items.filter(item => !main(item) && aboutSite(item)),
    ].map(item => JSON.stringify(shortened(item))),
    // One line each, so a value can't pass for another entry.
    ...metadata.metaTags
      .map(({ name, value }) => ({ name, value: value.replace(/\s+/g, " ") }))
      .filter(
        ({ name, value }) =>
          !SKIPPED_META_TAGS.test(name) && !seen.has(value) && seen.add(value)
      )
      .map(({ name, value }) => `${name}: ${value}`),
  ];
}

/**
 * @param {string} text - Text from the page.
 * @returns {string} The text with its closing tags escaped, so it can't end
 *   the block the prompt puts it in, whatever tag that uses.
 */
function escapeClosingTags(text) {
  return text.replace(/<(?=\s*\/)/g, "<\\");
}

/**
 * @param {string} pref - Comma-separated preference value.
 * @returns {Set<string>} The nonempty entries.
 */
export function parsePrefList(pref) {
  return new Set(
    pref
      .split(",")
      .map(key => key.trim())
      .filter(Boolean)
  );
}

/**
 * Reads the selected prompt placeholders in order. The |N suffix passes a
 * limit to the reader. Empty values omit their optional sections.
 *
 * @type {Record<
 *   string,
 *   (
 *     tab: MozTabbrowserTab,
 *     limit: number | undefined,
 *     readPage: (sufficientLength?: number) => Promise<?object>,
 *     metadata?: ?StructuredMetadata,
 *     info?: ?PageInfo
 *   ) => string | number | Promise<string>
 * >}
 */
const PROMPT_VALUES = {
  // Reading page text waits for load before the title is read.
  page_text: async (tab, limit, readPage) =>
    escapeClosingTags((await readPage(limit))?.text ?? "").slice(0, limit),
  page_anchors: async (tab, limit, readPage) => {
    const page = tab.linkedBrowser.currentURI.specIgnoringRef;
    const anchors = new Set();
    for (const href of (await readPage())?.links ?? []) {
      const url = URL.parse(href);
      if (url?.hash.length > 1 && url.href.slice(0, -url.hash.length) == page) {
        anchors.add(url.hash);
      }
    }
    if (!anchors.size) {
      return "";
    }
    // Fails when the page was left, so the rest isn't read from the next one.
    const found = await tab.linkedBrowser.browsingContext.currentWindowGlobal
      .getActor("SmartActionsPage")
      .keepFound([...anchors]);
    return found.slice(0, limit).join("\n");
  },
  page_metadata: async (tab, limit, _readPage, read, info) => {
    const metadata = read ?? (await readStructuredMetadata(tab.linkedBrowser));
    if (!metadata) {
      return "";
    }
    const lines = [];
    let length = 0;
    for (const entry of metadataLines(
      metadata,
      PAGE_KINDS[info?.kind]?.types
    ).map(escapeClosingTags)) {
      // Whole entries only, so the model never gets half of one.
      if (length + entry.length <= (limit ?? Infinity)) {
        lines.push(entry);
        length += entry.length + 1;
      }
    }
    return lines.join("\n");
  },
  // What the page's local actions read from it, one fact a line.
  page_facts: (_tab, _limit, _readPage, _metadata, info) =>
    info?.kind
      ? Object.entries(info)
          .filter(([key, value]) => key != "steps" && value != null)
          .map(([key, value]) => [
            key,
            key == "price" ? formatPrice(value) : value,
          ])
          .map(
            ([key, value]) =>
              `${key}: ${typeof value == "string" && key != "kind" ? lazy.sanitizeUntrustedContent(value) : value}`
          )
          .join("\n")
      : "",
  title: tab => lazy.sanitizeUntrustedContent(tab.label),
  url: tab => tab.linkedBrowser.currentURI.specIgnoringRef,
  open_tabs: (tab, limit) =>
    tab.documentGlobal.gBrowser.tabs
      .filter(other => {
        const uri = other.linkedBrowser.currentURI;
        return (
          other != tab &&
          (uri.schemeIs("http") || uri.schemeIs("https")) &&
          !isSensitive(other.label, uri.spec)
        );
      })
      .sort((a, b) => b.lastAccessed - a.lastAccessed)
      .slice(0, limit)
      .map(other => `- ${lazy.sanitizeUntrustedContent(other.label)}`)
      .join("\n"),
  locale: () => Services.locale.appLocale,
  // The local time, like the chat's, and its timezone, which it doesn't say.
  time: () =>
    `${lazy.getLocalIsoTime() ?? ""} ${Intl.DateTimeFormat().resolvedOptions().timeZone}`.trim(),
};

/**
 * @param {MozBrowser} browser
 * @param {boolean} automatic - Whether it would ask without a click.
 * @returns {Promise<?("error_page"|"rate_limited"|"sensitive")>} Why the model
 *   can't be asked about the browser's page: MLPA asked to wait, or it would ask
 *   on its own and the title or URL looks sensitive, as history does for
 *   memories, or it's an error page, like a site's check for bots.
 */
export async function skipReason(browser, automatic) {
  if (lazy.isGenerationRateLimited()) {
    return "rate_limited";
  }
  if (!automatic) {
    return null;
  }
  if (isSensitive(browser.contentTitle, browser.currentURI.spec)) {
    return "sensitive";
  }
  try {
    const { currentWindowGlobal } = browser.browsingContext;
    // Firefox's own, shown at the address that failed to load.
    if (currentWindowGlobal.documentURI.schemeIs("about")) {
      return "error_page";
    }
    const status = await currentWindowGlobal
      .getActor("SmartActionsPage")
      .status();
    return status >= 400 ? "error_page" : null;
  } catch {
    return null;
  }
}

/**
 * @param {...string} texts - A page's title and URL.
 * @returns {boolean} Whether any looks sensitive, as history does for
 *   memories.
 */
function isSensitive(...texts) {
  const detector = lazy.sensitiveInfoDetector;
  return texts.some(
    text =>
      detector.containsSensitiveInfo(text) ||
      detector.containsSensitiveKeywords(text)
  );
}

/**
 * Fills in the toolbar's prompt for the page shown in a tab and asks the
 * model for suggestions.
 *
 * @param {MozTabbrowserTab} tab - The tab the page is in, read throughout
 *   even if another is selected meanwhile.
 * @param {object} options
 * @param {number} options.count - How many to ask for, as {n}.
 * @param {() => Promise<string[]>} options.getLocalLabels - Labels of the page's buttons.
 * @param {?StructuredMetadata} [options.metadata] - The page's metadata if
 *   it was just read, so it isn't read again.
 * @param {?PageInfo} [options.pageInfo] - What the page declares it is.
 * @param {string} options.prompt - The template, with placeholders PROMPT_VALUES
 *   reads.
 * @param {SuggestionRequest} options.request - Gets the model asked and its whole
 *   answer.
 * @param {AbortSignal} options.signal
 * @param {Set<string>} options.skipped - Placeholders to leave empty.
 * @param {string[]} options.types - Types the model can suggest.
 * @returns {Promise<Suggestion[]>}
 */
export async function generateFromPrompt(
  tab,
  {
    count,
    getLocalLabels,
    metadata,
    pageInfo,
    prompt,
    request,
    signal,
    skipped,
    types,
  }
) {
  request.step = "prompt";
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
        cleanWhitespace: true,
        removeBoilerplate: true,
        sufficientLength,
        useSimpleText: true,
      }));
  const values = { n: count };
  for (const [key, read] of Object.entries(PROMPT_VALUES)) {
    if (used.has(key)) {
      values[key] = skipped.has(key)
        ? ""
        : await read(tab, used.get(key), readPage, metadata, pageInfo);
    }
  }
  // A jump needs a section link or the page text to say where it goes.
  const allowed = types.filter(
    type => type != "jump" || values.page_anchors || values.page_text
  );
  if (!allowed.length) {
    return [];
  }
  if (used.has("local_actions")) {
    const labels = skipped.has("local_actions") ? [] : await getLocalLabels();
    values.local_actions = labels
      .map(label => `- ${lazy.sanitizeUntrustedContent(label)}`)
      .join("\n");
  }
  for (const type of allowed) {
    values[`can_${type}`] = true;
  }
  signal.throwIfAborted();
  const message = lazy.renderPrompt(template, values);
  // TODO: Bug 2093449 - proper prompt feature instead of pref and chat model
  request.step = "engine";
  request.flowId = crypto.randomUUID();
  const conversation = await lazy.buildConversation(lazy.MODEL_FEATURES.CHAT, {
    flowId: request.flowId,
    maxRetries: 0,
  });
  request.model = conversation.engine.model;
  conversation.securityProperties.setPrivateData();
  conversation.securityProperties.setUntrustedInput();
  conversation.addUserMessage(message);
  const inferenceParams = {
    response_format: lazy.makeJSONSchemaBlob("SmartActions", {
      type: "object",
      properties: {
        actions: {
          type: "array",
          items: {
            ...SUGGESTION_SCHEMA,
            properties: {
              ...SUGGESTION_SCHEMA.properties,
              type: { type: "string", enum: allowed },
            },
          },
        },
      },
      required: ["actions"],
    }),
  };
  request.sent = {
    parameters: { ...conversation.parameters, ...inferenceParams },
    template,
    values,
  };
  request.step = "token";
  const token = await lazy.AuthProvider.getToken();
  request.step = "model";
  const result = await conversation
    .run({ inferenceParams, signal, token })
    .catch(error => {
      lazy.waitAfterRateLimit(error, conversation.engine);
      throw error;
    });
  request.answer = result?.finalOutput ?? null;
  request.usage = result?.usage;
  const actions = lazy.parseAndExtractJSON(result, {})?.actions;
  if (!Array.isArray(actions)) {
    return [];
  }
  request.answered = actions.length;
  return actions
    .filter(
      action =>
        lazy.suggestionValidator.validate(action).valid &&
        allowed.includes(action.type) &&
        action.label.trim()
    )
    .map(action => ({
      ...action,
      // By character, so it can't end in half an emoji.
      label: [...action.label].slice(0, lazy.maxLabelLength).join(""),
    }));
}

/**
 * @typedef {object} RequestEntry
 * @property {?AbortController} controller - Cancels pending work.
 * @property {SuggestionRequest} request - The state for this page.
 * @property {() => void} resolve - Releases waiters on cancellation.
 * @property {Promise<void>} settled - Completes when the request finishes or is dropped.
 * @property {?MozTabbrowserTab} tab - The source tab, until the request
 *   settles.
 * @property {number} [windowId] - The document the request is reading.
 */

/**
 * A window's requests for suggestions by page, kept for the pages shown last.
 * A request already sent finishes even when another tab is selected, so its
 * answer shows on return.
 */
export class SuggestionRequests {
  /** @type {Map<string, RequestEntry>} Requests by page, least recently shown first. */
  #entries = new Map();
  #size;
  #onSettled;

  /**
   * @param {() => number} size - How many pages to keep requests for.
   * @param {(page: string, request: ?SuggestionRequest) => void} onSettled
   *   Called when a request finishes, with null if it was discarded.
   */
  constructor(size, onSettled) {
    this.#size = size;
    this.#onSettled = onSettled;
  }

  /**
   * @param {?string} page
   * @returns {?SuggestionRequest} The page's request, now the most recently
   *   shown.
   */
  get(page) {
    const entry = this.#entries.get(page);
    if (!entry) {
      return null;
    }
    this.#entries.delete(page);
    this.#entries.set(page, entry);
    return entry.request;
  }

  /**
   * Lists the kept requests, least recently shown first, without marking
   * any as shown.
   *
   * @yields {[string, SuggestionRequest]} A page and its request.
   */
  *entries() {
    for (const [page, { request }] of this.#entries) {
      yield [page, request];
    }
  }

  /**
   * Asks for the page's suggestions, replacing what it had.
   *
   * @param {string} page
   * @param {MozTabbrowserTab} tab - The tab showing the page.
   * @param {(signal: AbortSignal, request: SuggestionRequest) =>
   *   Promise<Suggestion[]>} ask
   * @param {number} [delayMs] - How long to wait before sending.
   * @returns {Promise<void>} Completes when the request finishes or is dropped.
   */
  ask(page, tab, ask, delayMs = 0) {
    this.#delete(page);
    const completion = Promise.withResolvers();
    const entry = {
      controller: new AbortController(),
      request: { loading: true },
      resolve: completion.resolve,
      settled: completion.promise,
      tab,
    };
    this.#entries.set(page, entry);
    while (this.#entries.size > Math.max(this.#size(), 1)) {
      this.#delete(this.#entries.keys().next().value);
    }
    this.#runRequest(page, entry, entry.controller.signal, ask, delayMs).then(
      completion.resolve,
      completion.reject
    );
    return entry.settled;
  }

  /**
   * @param {string} page
   * @param {RequestEntry} entry
   * @param {AbortSignal} signal
   * @param {(signal: AbortSignal, request: SuggestionRequest) => Promise<Suggestion[]>} ask
   * @param {number} delayMs
   */
  async #runRequest(page, entry, signal, ask, delayMs) {
    const { request, tab } = entry;
    if (delayMs && !signal.aborted) {
      await new Promise(resolve => {
        const done = () => {
          lazy.clearTimeout(timer);
          signal.removeEventListener("abort", done);
          resolve();
        };
        const timer = lazy.setTimeout(done, delayMs);
        signal.addEventListener("abort", done, { once: true });
      });
    }
    if (signal.aborted) {
      return;
    }
    if (!tab.isConnected || this.#isStale(page, entry)) {
      this.#delete(page, entry);
      this.#onSettled(page, null);
      return;
    }
    entry.windowId = tab.linkedBrowser.innerWindowID;
    try {
      request.suggestions = await ask(signal, request);
    } catch (error) {
      request.error = String(error);
    }
    if (signal.aborted) {
      return;
    }
    // A failure in a tab that closed says nothing about the page.
    const stale =
      this.#isStale(page, entry) || (request.error && !tab.isConnected);
    request.loading = false;
    entry.controller = null;
    entry.tab = null;
    if (stale) {
      this.#delete(page, entry);
    }
    this.#onSettled(page, stale ? null : request);
  }

  /**
   * @param {?string} page
   * @returns {Promise<void>} Resolves once the page's request settles or is
   *   dropped.
   */
  settled(page) {
    return this.#entries.get(page)?.settled ?? Promise.resolve();
  }

  /**
   * @param {?string} page
   * @param {?RequestEntry} [entry] - The request to cancel and drop.
   */
  #delete(page, entry = this.#entries.get(page)) {
    if (!entry || this.#entries.get(page) !== entry) {
      return;
    }
    this.#entries.delete(page);
    entry.controller?.abort();
    entry.resolve();
  }

  /**
   * Drops a page's request, so the page asks again.
   *
   * @param {string} page
   */
  forget(page) {
    this.#delete(page);
  }

  /**
   * Drops the requests still waiting to be sent, for pages other than this
   * one, which were left right away.
   *
   * @param {?string} page
   */
  dropWaiting(page) {
    for (const [other, entry] of this.#entries) {
      if (other != page && entry.controller && entry.windowId === undefined) {
        this.#delete(other);
      }
    }
  }

  /**
   * Drops the requests reading a page that their tab navigated away from or
   * reloaded since they were sent.
   *
   * @returns {Set<string>} The pages it dropped requests for.
   */
  dropStale() {
    const dropped = new Set();
    for (const [page, entry] of this.#entries) {
      if (this.#isStale(page, entry)) {
        this.#delete(page, entry);
        dropped.add(page);
      }
    }
    return dropped;
  }

  /**
   * @param {string} page
   * @param {RequestEntry} entry
   * @returns {boolean} Whether a live tab has left the request's page or
   *   document.
   */
  #isStale(page, { controller, tab, windowId }) {
    if (!controller || !tab.isConnected) {
      return false;
    }
    const browser = tab.linkedBrowser;
    return (
      browser.currentURI.specIgnoringRef !== page ||
      (windowId !== undefined && browser.innerWindowID !== windowId)
    );
  }

  /**
   * @param {object} [options]
   * @param {boolean} [options.keepAnswers] - Cancel only unfinished requests.
   */
  clear({ keepAnswers = false } = {}) {
    for (const [page, entry] of this.#entries) {
      if (!keepAnswers || entry.controller) {
        this.#delete(page, entry);
      }
    }
  }
}
