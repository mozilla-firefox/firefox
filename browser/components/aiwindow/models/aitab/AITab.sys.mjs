/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/** @import { ChatConversation } from "moz-src:///browser/components/aiwindow/ui/modules/ChatConversation.sys.mjs" */
/** @import { Conversation } from "moz-src:///browser/components/aiwindow/models/Conversation.sys.mjs" */
/** @import { A2UISurface, ValidationEnv, ValidationError } from "moz-src:///browser/components/aiwindow/models/aitab/AITabValidation.sys.mjs" */
/** @import { AITabSource } from "moz-src:///browser/components/aiwindow/models/aitab/AITabSources.sys.mjs" */
/** @import { AITabRow } from "moz-src:///browser/components/aiwindow/ui/modules/AITabStore.sys.mjs" */

import { isSmartPageURL } from "chrome://browser/content/aiwindow/modules/TrustedInternalURLs.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import { UrlTokenizer } from "moz-src:///browser/components/aiwindow/ui/modules/UrlTokenizer.sys.mjs";
import { sanitizeUntrustedContent } from "moz-src:///browser/components/aiwindow/models/ChatUtils.sys.mjs";
import {
  AITabSources,
  CANCELED_RESULT,
  MAX_AITAB_CONTEXT_TABS,
  PAGE_BREAK,
} from "moz-src:///browser/components/aiwindow/models/aitab/AITabSources.sys.mjs";
import {
  AITabSurface,
  linkKey,
} from "moz-src:///browser/components/aiwindow/models/aitab/AITabSurface.sys.mjs";
import { AITabValidation } from "moz-src:///browser/components/aiwindow/models/aitab/AITabValidation.sys.mjs";
import {
  DEFAULT_AITAB_PAGE_TYPE,
  doesAITabPageOwnConversation,
  getAITabPageType,
} from "moz-src:///browser/components/aiwindow/ui/modules/AITabPageTypes.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  A2UI: "moz-src:///browser/components/aiwindow/ui/modules/A2UI.sys.mjs",
  AIStorage: "moz-src:///toolkit/components/ai/AIStorage.sys.mjs",
  AIWindow:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindow.sys.mjs",
  AITabStore:
    "moz-src:///browser/components/aiwindow/ui/modules/AITabStore.sys.mjs",
  assignChecklistItemIds:
    "moz-src:///browser/components/aiwindow/models/aitab/AITabChecklist.sys.mjs",
  AuthProvider:
    "moz-src:///browser/components/aiwindow/models/AuthProvider.sys.mjs",
  captureThumbnail:
    "moz-src:///browser/components/aiwindow/models/HistoryThumbnails.sys.mjs",
  getImageUrls:
    "moz-src:///browser/components/aiwindow/ui/modules/A2UI.sys.mjs",
  ConversationStore:
    "moz-src:///browser/components/aiwindow/ui/modules/ConversationStore.sys.mjs",
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  buildConversation:
    "moz-src:///browser/components/aiwindow/models/PromptLoader.sys.mjs",
  buildEngineForFeature:
    "moz-src:///browser/components/aiwindow/models/PromptLoader.sys.mjs",
  errorPlace: "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  getLocalIsoTime:
    "moz-src:///browser/components/aiwindow/models/ChatUtils.sys.mjs",
  isAllowedURLProtocol:
    "moz-src:///browser/components/aiwindow/models/SecurityProperties.sys.mjs",
  loadPrompt:
    "moz-src:///browser/components/aiwindow/models/PromptLoader.sys.mjs",
  MODEL_FEATURES: "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  renderPrompt: "moz-src:///browser/components/aiwindow/models/Utils.sys.mjs",
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
  console: () =>
    console.createInstance({
      logModule: "AITab",
      maxLogLevelPref: "browser.smartwindow.conversation.logLevel",
    }),
  l10n: () => new Localization(["preview/aiWindow.ftl"], true),
  aiSchemeEnabled: { pref: "browser.smartwindow.aitab.ai-scheme.enabled" },
});

// Heading for the `modifyInstructions` section. A modification continues the
// conversation that produced the page, so this marks which turn's surface the
// instructions apply to: the one the model wrote last.
const MODIFY_CONTENT_HEADING =
  "## Instructions for modifications from previous response";

// How many times the model is asked to correct a reply that is not valid JSON
// or a surface that fails validation, before the generation fails with
// "invalid_json" or "invalid_format". The limit is for the generation, not for
// each type of failure.
const MAX_FORMAT_RETRIES = 1;
// Cap on the validation errors the correction request lists, and on the length
// of each. One mistake repeated across a table's rows makes one error per row,
// and an error can quote what the model wrote.
const MAX_RETRY_ERRORS = 10;
const MAX_RETRY_ERROR_CHARS = 300;
// Heading for the correction request. The validation errors follow it.
const RETRY_CONTENT_HEADING =
  "## Your previous response did not match the required format";
// The instruction that closes the correction request.
const RETRY_INSTRUCTION =
  "Correct these errors and return the complete JSON object again. Change only what the errors name. Return only the JSON object.";

// Cap on each free-text parameter the model fills in (`focus` and
// `modifyInstructions`). Both re-enter the generation prompt, and nothing the
// model is told bounds how much it writes into them.
const MAX_INSTRUCTION_CHARS = 1500;

// Ceiling on the generation history handed to the model. A modification only
// ever adds to that history — the surface it wrote, plus the turn asking for
// the next change — and past roughly this much the output degrades, so the
// request is refused rather than answered badly.
const MAX_HISTORY_CHARS = 100000;

// The viewer page for AITab pages. The `page` query string parameter names the
// slug the page data is loaded from.
const AITAB_VIEWER_BASE = "about:smartpage?page=";

const HISTORY_LIMIT_ERROR = "No more modifications are supported";

const SAVE_FAILED_RESULT = Object.freeze({
  error: "the page could not be saved",
  code: "save_failed",
});

/**
 * How AITab.persistPage writes a page: as a new page, as the next version of
 * a stored page, or as a new page under the slug reserved as its
 * `metadata.id`.
 */
export const AITAB_PERSIST_ACTIONS = Object.freeze({
  CREATE: "create",
  EDIT: "edit",
  CREATE_RESERVED: "create-reserved",
});

/** @typedef {(typeof AITAB_PERSIST_ACTIONS)[keyof typeof AITAB_PERSIST_ACTIONS]} AITabPersistAction */

/**
 * How a surface came to be: what was asked for, and what it was built from.
 *
 * @typedef {object} AITabContext
 * @property {string} creationPrompt - The user's focus, or "" when none was given.
 * @property {AITabSource[]} urlsUsed - The source pages, in the order requested.
 * @property {object[]} relevantMemories - Memories that informed the page.
 */

/**
 * Metadata derived from a validated surface, for the caller to persist or
 * display. Not sent to the viewer, which only receives the surface.
 *
 * @typedef {object} AITabMetadata
 * @property {string} id - Slug of `title` (see `slugify`), or the slug being
 *   revised when this generation modified an existing page.
 * @property {string} [convId] - Id of the chat that owns the page being
 *   revised, which keeps it whichever chat asked for the revision. Absent for
 *   a new page, which belongs to the chat that asked for it.
 * @property {number} pageType - One of AITAB_PAGE_TYPES: the type asked
 *   for, or the type of the page being revised.
 * @property {string} toolConvId - Id of the conversation the surface was
 *   composed in, in the ConversationStore. Stored alongside the page so a
 *   later modification can continue that exchange, and so deleting the page
 *   can clear it.
 * @property {string} title - The surface's Header title, falling back to the
 *   user's focus, the single source page's title, then a localized default.
 * @property {string} howCreated - How the page was generated.
 * @property {AITabContext} context - What the page was generated from.
 */

/**
 * The result of a generation attempt: metadata plus the validated surface, or
 * a description of what went wrong and its canonical error code (the one
 * reported to telemetry).
 *
 * `deniedUrls` lists the requested URLs that the conversation's security
 * properties refused to read, so the page was built without them.
 *
 * `stored` is the row the page was saved as, present only when generateAITab
 * was given a `slugSuggestion` and so saved the page itself.
 *
 * A failure's `cause` is what was thrown, if anything was.
 *
 * @typedef {{metadata: AITabMetadata, surface: A2UISurface, deniedUrls: string[], stored?: AITabRow} | {cause?: unknown, code: string, error: string}} AITabResult
 */

/**
 * The aitab prompt set: a conversation wired to the aitab model, and the
 * prompt templates to render into it.
 *
 * @typedef {object} PromptSet
 * @property {Conversation} conversation - Conversation wired to the aitab
 *   model: the one being continued, or a fresh one.
 * @property {string} system - System-instructions template, taking `{schemas}`
 *   and optionally `{pageTypeInstructions}`.
 * @property {string} addendum - The page type's system prompt addendum
 *   template, filled into the system prompt's `{pageTypeInstructions}`, or ""
 *   when there is none.
 * @property {string} user - User-data template, taking `{focus}` and `{pageContent}`.
 */

/**
 * The AITab generation service. Everything is static: the class holds no
 * per-instance state and is never constructed.
 *
 * Private helpers are referenced as `AITab.#name` rather than `this.#name` so
 * the public methods keep working when callers destructure them off the class.
 */
export class AITab {
  /**
   * Build the viewer URL for a stored page: its ai: origin when pages are
   * stored there, about:smartpage otherwise. Nothing about the page travels in
   * the URL.
   *
   * @param {string} slug - The persisted page's slug.
   * @returns {string}
   */
  static buildViewerURL(slug) {
    return lazy.aiSchemeEnabled
      ? `ai://${slug}/`
      : `${AITAB_VIEWER_BASE}${slug}`;
  }

  /**
   * Deletes every version of a stored page, the conversation that generated
   * it and its history entries.
   *
   * This cannot be in one transaction because Conversations and AITabs live in different databases.
   * The pages go first: a conversation with no pages is unreachable, while pages
   * that outlive their conversation would still load by slug.
   * Once the pages are gone, the delete has happened.
   * Leftover conversation or history entries are logged rather than thrown.
   *
   * @param {string} slug - The persisted page's slug.
   * @param {object} [options]
   * @param {string[]} [options.historyUrls=[]] - Other URLs naming the same
   *   page, such as a tab URL spelled differently, to remove from history too.
   * @returns {Promise<boolean>} Whether a page with that slug existed.
   */
  static async deletePage(slug, { historyUrls = [] } = {}) {
    const page = await lazy.AITabStore.getBySlug(slug);
    if (!page) {
      return false;
    }
    await lazy.AITabStore.deleteBySlug(page.slug);

    // Delete the generation conversation because it holds the text extracted
    // from every source page. Leave `convId` intact for page types backed by
    // the user's own chat, and delete it when the page type declares ownership
    // (such as RESEARCH).
    const convIdsToDelete = [];
    if (page.toolConvId) {
      convIdsToDelete.push(page.toolConvId);
    }
    if (
      page.convId &&
      page.convId !== page.toolConvId &&
      doesAITabPageOwnConversation(page.pageType)
    ) {
      convIdsToDelete.push(page.convId);
    }
    for (const convId of convIdsToDelete) {
      try {
        await lazy.ConversationStore.deleteConversationById(convId);
      } catch (error) {
        lazy.console.error(
          "Deleted an AI Tab page but could not delete its conversation",
          error
        );
      }
    }

    try {
      await lazy.PlacesUtils.history.remove([
        ...new Set([
          `${AITAB_VIEWER_BASE}${page.slug}`,
          `ai://${page.slug}/`,
          ...historyUrls,
        ]),
      ]);
    } catch (error) {
      lazy.console.error(
        "Deleted an AI Tab page but could not remove it from history",
        error
      );
    }

    try {
      await lazy.AIStorage.clear(page.slug);
    } catch (error) {
      lazy.console.error(
        "Deleted an AI Tab page but could not clear its ai: origin",
        error
      );
    }
    return true;
  }

  /**
   * Selects up to MAX_AITAB_CONTEXT_TABS unique context urls (http, https
   * or a smartpage) to build an AITab. Prioritizes candidate urls from
   * open tabs (sorted by lastAccessed), followed by the remaining
   * candidates as urls/mentions from the chat conversation.
   *
   * @param {string[]} candidateUrls - Candidate context urls.
   * @returns {string[]}
   */
  static selectContextUrls(candidateUrls) {
    if (!Array.isArray(candidateUrls)) {
      return [];
    }
    const candidates = new Set(
      candidateUrls.filter(
        url => lazy.isAllowedURLProtocol(url) || isSmartPageURL(URL.parse(url))
      )
    );
    const openTabUrls = new Set(
      lazy.BrowserWindowTracker.orderedWindows
        .filter(win => !win.closed && lazy.AIWindow.isAIWindowActive(win))
        .flatMap(win => win.gBrowser.tabs)
        .filter(tab => candidates.has(tab.linkedBrowser.currentURI.spec))
        .sort((a, b) => b.lastAccessed - a.lastAccessed)
        .map(tab => tab.linkedBrowser.currentURI.spec)
    );
    return Array.from(openTabUrls.union(candidates)).slice(
      0,
      MAX_AITAB_CONTEXT_TABS
    );
  }

  /**
   * Generate an AITab from a list of URLs, content handed over inline, or both.
   * Each URL's readable content is pulled via get_page_content, then an LLM
   * composes a structured A2UI surface that is validated against the packaged
   * catalog. The validated surface and its derived metadata are returned to the
   * caller, to save with persistPage — no HTML is assembled here (rendering
   * happens in about:smartpage). If generation fails, an `error` string
   * describing the problem is returned instead.
   *
   * `modifySlug` revises a stored page instead of writing a new one: the
   * conversation that composed that page is loaded and continued, so the model
   * edits the surface it already wrote rather than being handed it back as
   * source content. Only a page belonging to `conversation` can be revised.
   *
   * `slugSuggestion` reserves the new page's slug before generation starts, so
   * the caller knows it while the page is still being generated. The page is
   * then saved here. Nothing is stored until it is saved, so if generation
   * fails the slug never names a page.
   *
   * @param {object} options
   * @param {string[]} [options.urlList] - The URLs to include, already expanded
   *   from URL tokens by the tool dispatcher. Trims at MAX_AITAB_URLS urls.
   * @param {string} [options.focus] - What the user wants the page to focus
   *   on. Cut to MAX_INSTRUCTION_CHARS.
   * @param {string} [options.rawContent] - Content supplied inline rather than
   *   fetched, appended to the source text as its own PAGE_BREAK section.
   *   Shares the source-text budget with the pages.
   * @param {string} [options.modifySlug] - Slug of the stored page to revise.
   * @param {string} [options.modifyInstructions] - What to change about it.
   *   Cut to MAX_INSTRUCTION_CHARS.
   * @param {number} [options.pageType] - One of AITAB_PAGE_TYPES, for a new
   *   page. A revision keeps the type of the page it revises.
   * @param {string} [options.howInitiated] - How the generation was requested,
   *   for telemetry: tab_list, tab_group, fxms, chat, chat_followup,
   *   digest or refresh.
   * @param {AbortSignal} [options.signal] - Cancels the generation. Checked at
   *   every await boundary here and in #generateStructuredSurface, and passed to
   *   the page extractions so they can be torn down early.
   * @param {string} [options.slugSuggestion] - The slug the caller would like
   *   for a new page. It is slugified and sent back to the caller with `onSlugReserved`.
   * @param {function(string): void} [options.onSlugReserved] - Called with
   *   the reserved slug before the page is generated.
   * @param {ChatConversation} conversation
   * @returns {Promise<AITabResult>} The derived metadata and validated
   *   surface, or an error description.
   */
  static async generateAITab(
    {
      urlList,
      focus = "",
      rawContent,
      modifySlug,
      modifyInstructions,
      pageType = DEFAULT_AITAB_PAGE_TYPE,
      howInitiated = "chat",
      signal,
      slugSuggestion,
      onSlugReserved,
    } = {},
    conversation
  ) {
    if (!getAITabPageType(pageType)) {
      throw new Error(
        `generateAITab() called with unknown page type ${pageType}`
      );
    }
    if (slugSuggestion && modifySlug) {
      throw new Error(
        "generateAITab() cannot reserve a slug for a modification"
      );
    }

    const urls = Array.isArray(urlList)
      ? urlList
          .filter(url => typeof url == "string")
          .slice(0, MAX_AITAB_CONTEXT_TABS)
      : [];
    const rawText = typeof rawContent == "string" ? rawContent.trim() : "";
    const slug = typeof modifySlug == "string" ? modifySlug.trim() : "";

    const initiateExtra = {
      num_tabs: urls.length,
      how_initiated: howInitiated,
      raw_content_len: typeof rawContent == "string" ? rawContent.length : 0,
    };
    if (slug) {
      Glean.smartWindow.aitabEditInitiate.record(initiateExtra);
    } else {
      Glean.smartWindow.aitabCreateInitiate.record({
        ...initiateExtra,
        num_tabs_total_attempted: Array.isArray(urlList) ? urlList.length : 0,
      });
    }

    const startTime = ChromeUtils.now();
    const stats = { charsRead: 0, charsOut: 0, retryReason: "" };
    const options = {
      urls,
      rawText,
      slug,
      focus,
      modifyInstructions,
      pageType,
      signal,
      stats,
      slugSuggestion,
      onSlugReserved,
    };
    const result = await AITab.#generate(options, conversation);

    const completeExtra = {
      components_converted: JSON.stringify(
        result.surface ? new lazy.A2UI(result.surface).conversions() : []
      ),
      components_used: result.surface
        ? AITabSurface.componentsUsed(result.surface)
        : "[]",
      how_initiated: howInitiated,
      is_success: !result.error,
      num_chars_out: stats.charsOut,
      num_chars_read: stats.charsRead,
      seconds_elapsed: Math.round((ChromeUtils.now() - startTime) / 1000),
    };
    if (result.error) {
      completeExtra.error = result.code;
      Object.assign(completeExtra, lazy.errorPlace(result.cause));
    }
    if (stats.retryReason) {
      completeExtra.retry_reason = stats.retryReason;
    }
    if (slug) {
      Glean.smartWindow.aitabEditComplete.record(completeExtra);
    } else {
      Glean.smartWindow.aitabCreateComplete.record(completeExtra);
    }

    return result.error ? { error: result.error, code: result.code } : result;
  }

  /**
   * Stores a generated page. A new page gets a slug of its own and belongs to
   * `conversation`; a modification is written as the next version of the slug
   * it revised, keeps the chat that owns it, and the versions it replaces are
   * dropped: only one is kept for now. A page whose slug was reserved is
   * stored under exactly that slug. The page is also written as the AITab
   * document of its ai: origin.
   *
   * @param {AITabResult} result - A successful result from generateAITab.
   * @param {ChatConversation} conversation - The chat that asked for the page.
   * @param {AITabPersistAction} actionType - One of AITAB_PERSIST_ACTIONS.
   * @returns {Promise<AITabRow>} The row that was written: `uuid` identifies
   *   this one version, `slug` the page across every version of it.
   */
  static async persistPage({ metadata, surface }, conversation, actionType) {
    const { context, convId, pageType, toolConvId, ...pageMetadata } = metadata;
    const page = {
      convId: convId ?? conversation.id,
      toolConvId,
      slug: metadata.id,
      pageType,
      title: metadata.title,
      context,
      components: { metadata: pageMetadata, surface },
    };

    let stored;
    switch (actionType) {
      case AITAB_PERSIST_ACTIONS.EDIT:
        stored = await lazy.AITabStore.edit(page);
        // Nothing loads an older version yet, so keeping them would leave
        // behind a full copy of the page once per revision. Best-effort: the
        // version just written is already the one that resolves by slug, so a
        // failed prune leaves a stale row rather than a broken page.
        await lazy.AITabStore.deleteVersionsBefore(
          stored.slug,
          stored.version
        ).catch(e =>
          lazy.console.error("Could not prune old AI Tab versions", e.message)
        );
        break;
      case AITAB_PERSIST_ACTIONS.CREATE_RESERVED:
        stored = await lazy.AITabStore.createReserved(page);
        break;
      case AITAB_PERSIST_ACTIONS.CREATE:
        stored = await lazy.AITabStore.create(page);
        break;
      default:
        throw new Error(
          `persistPage() called with unknown action ${actionType}`
        );
    }

    if (actionType != AITAB_PERSIST_ACTIONS.EDIT) {
      await lazy.AIStorage.clear(stored.slug).catch(e =>
        lazy.console.error("Could not clear the ai: origin", e.message)
      );
    }

    await lazy.AIStorage.putPage(stored.slug, {
      title: page.title,
      components: page.components,
    }).catch(e =>
      lazy.console.error("Could not store the AI Tab page", e.message)
    );

    return stored;
  }

  /**
   * The body of generateAITab, with its options already normalized. Refuses a
   * request it cannot build a page for before doing any work, then reserves
   * the slug if one was suggested, and composes the page.
   *
   * @param {object} options
   * @param {string[]} options.urls
   * @param {string} options.rawText
   * @param {string} options.slug - Slug of the page to revise, or "".
   * @param {string} options.focus
   * @param {string} [options.modifyInstructions]
   * @param {number} options.pageType - The type for a new page; ignored for a
   *   revision.
   * @param {AbortSignal} [options.signal]
   * @param {{charsRead: number, charsOut: number, retryReason: string}} options.stats -
   *   Filled in with the characters sent to and received from the model, and
   *   the error code of a reply that the model was asked to correct.
   * @param {string} [options.slugSuggestion] - Reserve this slug, slugified,
   *   for a new page, and save the page under it.
   * @param {function(string): void} [options.onSlugReserved] - Called with
   *   the reserved slug before the page is composed.
   * @param {ChatConversation} conversation
   * @returns {Promise<AITabResult|{error: string, code: string}>} On failure,
   *   `code` is the canonical error code reported to telemetry.
   */
  static async #generate(
    {
      urls,
      rawText,
      slug,
      focus,
      modifyInstructions,
      pageType,
      signal,
      stats,
      slugSuggestion,
      onSlugReserved,
    },
    conversation
  ) {
    // A modification already has a page to work from, so it needs no material
    // of its own; anything else has to bring something to build one out of.
    if (!urls.length && !rawText && !slug) {
      return {
        error: "no URLs or content were provided to build a page from",
        code: "no_content",
      };
    }

    if (signal?.aborted) {
      return CANCELED_RESULT;
    }

    // Resolved before any content is fetched: a slug that names no page of
    // this conversation's is the model's mistake to correct, not work to pay
    // for.
    let prior = null;
    if (slug) {
      prior = await AITabSources.loadPageToModify(slug, conversation);
      if (prior.error) {
        return prior;
      }

      if (signal?.aborted) {
        return CANCELED_RESULT;
      }
    }

    const pageOptions = {
      urls,
      rawText,
      focus,
      modifyInstructions,
      pageType,
      signal,
      stats,
      prior,
    };
    if (!slugSuggestion) {
      return AITab.#composePage(pageOptions, conversation);
    }

    let reservedSlug;
    try {
      reservedSlug = await lazy.AITabStore.reserveSlug(
        AITab.slugify(slugSuggestion)
      );
    } catch (error) {
      lazy.console.error("Could not reserve an AI Tab slug", error);
      return SAVE_FAILED_RESULT;
    }

    try {
      onSlugReserved?.(reservedSlug);
      const result = await AITab.#composePage(pageOptions, conversation);
      if (result.error) {
        return result;
      }

      result.metadata.id = reservedSlug;
      try {
        const stored = await AITab.persistPage(
          result,
          conversation,
          AITAB_PERSIST_ACTIONS.CREATE_RESERVED
        );
        return { ...result, stored };
      } catch (error) {
        lazy.console.error("Could not save the AI Tab page", error);
        return SAVE_FAILED_RESULT;
      }
    } finally {
      lazy.AITabStore.releaseSlug(reservedSlug);
    }
  }

  /**
   * Read the sources, have the model compose the surface, and derive the
   * page's metadata.
   *
   * @param {object} options - As #generate takes them.
   * @param {string[]} options.urls
   * @param {string} options.rawText
   * @param {string} options.focus
   * @param {string} [options.modifyInstructions]
   * @param {number} options.pageType
   * @param {AbortSignal} [options.signal]
   * @param {{charsRead: number, charsOut: number, retryReason: string}} options.stats
   * @param {{page: AITabRow, conversation: Conversation}|null} options.prior -
   *   The page being revised, from AITabSources.loadPageToModify.
   * @param {ChatConversation} conversation
   * @returns {Promise<AITabResult|{error: string, code: string}>}
   */
  static async #composePage(
    {
      urls,
      rawText,
      focus,
      modifyInstructions,
      pageType,
      signal,
      stats,
      prior,
    },
    conversation
  ) {
    const effectivePageType = prior ? prior.page.pageType : pageType;
    const sources = await AITabSources.collectSources({
      urls,
      rawText,
      sourceTextBudget: getAITabPageType(effectivePageType).sourceTextBudget,
      conversation,
      signal,
    });

    if (sources.error) {
      return sources;
    }
    const { urlsUsed, readUrls, deniedUrls, sourceText } = sources;

    const focusText = AITab.#capped(focus);

    // Compose the surface with the LLM. Modification instructions only mean
    // something alongside the conversation they revise, so they are dropped
    // when there is no page to modify. With no new sources to carry it, the
    // focus is the only place a modification's request can be, so it stands in
    // for missing instructions.
    let instructions = "";
    if (prior) {
      instructions =
        AITab.#capped(modifyInstructions) || (sourceText ? "" : focusText);
    }
    const structured = await AITab.#generateStructuredSurface({
      sourceText,
      focus: focusText,
      modifyInstructions: instructions,
      priorConversation: prior?.conversation,
      pageType: effectivePageType,
      priorPage: prior?.page,
      allowedLinks: conversation?.securityProperties.untrustedInput
        ? AITab.#allowedLinks({ conversation, readUrls, prior })
        : null,
      signal,
      stats,
    });

    if (signal?.aborted) {
      return CANCELED_RESULT;
    }

    if (structured.error) {
      return structured;
    }

    // Every page in urlList was extracted into this conversation, so it holds
    // private data (a credentialed page load) and untrusted input (arbitrary
    // web content, possibly carrying a prompt injection). Security flags on
    // this tool conversation will be used when getPageContent is called on the
    // associated generated page: bug 2069128 propagates untrustedInput from
    // here to the chat conversation that reads it.
    const toolConversation = structured.conversation;
    toolConversation.securityProperties.setPrivateData();
    toolConversation.securityProperties.setUntrustedInput();
    toolConversation.securityProperties.commit();

    // Inherit the chat's URL ledgers, and nothing beyond them. Search result
    // URLs carry their own anonymous-fetch exemption, so they come across
    // separately rather than being folded in as ordinary seen URLs.
    toolConversation.addSeenUrls(conversation?.seenUrls ?? []);
    toolConversation.addSerpUrlsForAnonymousFetch(
      conversation?.serpUrlsForAnonymousFetch ?? []
    );

    // Awaited, not fired and forgotten: the stored page points back at this
    // row through its tool_conv_id, and a modification can only continue the
    // exchange once it has landed. A failure still yields a usable page, so it
    // is logged rather than failing the generation.
    toolConversation.updatedDate = Date.now();
    await toolConversation
      .save()
      .catch(error =>
        lazy.console.error(`Could not save tool conversation: ${error}`)
      );

    // A revision keeps its previous sources even if this turn adds none.
    const pageSources = AITabSources.mergeSources(
      prior?.page.context?.urlsUsed,
      urlsUsed
    );
    // Fill in link-item favicons from Places, before the surface is linked or
    // stored.
    await AITab.#hydrateFavicons(structured.surface, signal);

    if (signal?.aborted) {
      return CANCELED_RESULT;
    }

    const title =
      AITabSurface.titleFromSurface(structured.surface) ||
      // A revision that comes back untitled keeps the title it had, which is
      // more specific than anything this turn could fall back to.
      prior?.page.title ||
      focusText ||
      (urls.length === 1 && urlsUsed[0].title) ||
      lazy.l10n.formatValueSync("ai-tab-default-page-title");

    /** @type {AITabMetadata} */
    const metadata = {
      id: prior ? prior.page.slug : AITab.slugify(title),
      convId: prior?.page.convId,
      pageType: effectivePageType,
      toolConvId: toolConversation.id,
      title,
      howCreated: "chat",
      context: {
        creationPrompt: prior?.page.context?.creationPrompt || focusText,
        urlsUsed: pageSources,
        relevantMemories: [],
      },
    };

    return { metadata, surface: structured.surface, deniedUrls };
  }

  /**
   * The URLs a generated page may link to: those the chat has seen, its
   * search results and @mentions, the pages read for this turn, and, for a
   * revision, the links already on the page.
   *
   * @param {object} options
   * @param {ChatConversation} options.conversation - The chat asking for the
   *   page.
   * @param {string[]} options.readUrls - Pages read for this turn.
   * @param {{page: AITabRow, conversation: Conversation}|null} options.prior -
   *   The page being revised, from AITabSources.loadPageToModify.
   * @returns {Set<string>} Normalized URLs (see linkKey).
   */
  static #allowedLinks({ conversation, readUrls, prior }) {
    const urls = [
      ...(conversation?.seenUrls ?? []),
      ...(conversation?.serpUrlsForAnonymousFetch ?? []),
      ...(conversation?.getAllMentionURLs() ?? []),
      ...readUrls,
      ...AITabSurface.linkedUrls(prior?.page.components?.surface),
    ];
    return new Set(urls.map(linkKey).filter(Boolean));
  }

  /**
   * A model-supplied free-text parameter, trimmed and cut to
   * MAX_INSTRUCTION_CHARS.
   *
   * @param {*} text - The parameter as the model sent it, which is not
   *   guaranteed to be a string.
   * @returns {string}
   */
  static #capped(text) {
    return typeof text == "string"
      ? text.trim().slice(0, MAX_INSTRUCTION_CHARS)
      : "";
  }

  /**
   * Prepare thumbnails for the images selected in a saved page.
   *
   * @param {A2UISurface} surface - Saved page surface.
   * @param {AITabSource[]} sources - Sources with preview URLs.
   */
  static async capturePageThumbnails(surface, sources) {
    if (!sources.some(source => source?.imageUrl)) {
      return;
    }

    const page = new lazy.A2UI(surface).toUI();
    const imageUrls = AITab.getSourceImageUrls(
      lazy.getImageUrls(page),
      sources
    );
    await Promise.all(Array.from(imageUrls, url => lazy.captureThumbnail(url)));
  }

  /**
   * @param {Set<string>} imageUrls - Image URLs selected in the generated page.
   * @param {AITabSource[]} [sources] - Page sources with collected previews.
   * @returns {Set<string>} Selected HTTP(S) previews from those sources.
   */
  static getSourceImageUrls(imageUrls, sources) {
    const sourceImageUrls = new Set();
    if (!imageUrls.size || !Array.isArray(sources)) {
      return sourceImageUrls;
    }

    for (const source of sources) {
      const imageUrl = source?.imageUrl;
      if (imageUrls.has(imageUrl) && lazy.isAllowedURLProtocol(imageUrl)) {
        sourceImageUrls.add(imageUrl);
      }
    }
    return sourceImageUrls;
  }

  /**
   * Make the browser the only source of link-item favicons: on the surface's
   * SourceLink items (the SourceLinks component, Header.references, and each
   * Highlights item's `sources`) and Card items, drop whatever the model put
   * in `favicon` — the catalog accepts the property, so instructing the model
   * to leave it out is no guarantee — and fill it from the favicons Places
   * has stored. Mutates `surface` in place; best-effort — an item keeps no
   * `favicon` when Places has none or the lookup fails.
   *
   * Places only has favicons for sites the user has visited, so these images
   * automatically count as seen URLs and are not subject to security
   * restrictions.
   *
   * @param {A2UISurface} surface
   * @param {AbortSignal} [signal] - Stops the remaining Places lookups (the
   *   caller re-checks it and discards the surface).
   */
  static async #hydrateFavicons(surface, signal) {
    const dataModel = surface?.dataModel ?? {};
    const itemsOf = value => {
      let items = value;
      if (AITabValidation.isBinding(value)) {
        // resolvePath needs an absolute pointer, and validation skips
        // relative (template-scope) paths, so those must not resolve here
        // either. The resolved array is the same object the serialized
        // surface carries, so mutating its items reaches the output.
        items = value.path.startsWith("/")
          ? AITabValidation.resolvePath(dataModel, value.path)
          : undefined;
      }
      return Array.isArray(items) ? items : [];
    };

    const linkItems = [];
    for (const component of surface?.components ?? []) {
      switch (component?.component) {
        case "SourceLinks":
        case "Cards":
          linkItems.push(...itemsOf(component.items));
          break;
        case "Header":
          linkItems.push(...itemsOf(component.references?.items));
          break;
        case "Highlights":
          for (const item of itemsOf(component.items)) {
            linkItems.push(...itemsOf(item?.sources?.items));
          }
          break;
      }
    }

    // One Places lookup per unique href; sources typically repeat across the
    // header references and per-highlight sources.
    const faviconByHref = new Map();
    for (const item of linkItems) {
      if (!item || typeof item != "object") {
        continue;
      }
      delete item.favicon;
      if (typeof item.href != "string" || signal?.aborted) {
        continue;
      }
      if (!faviconByHref.has(item.href)) {
        faviconByHref.set(item.href, await AITab.#getFaviconURL(item.href));
      }
      const favicon = faviconByHref.get(item.href);
      if (favicon) {
        item.favicon = favicon;
      }
    }
  }

  /**
   * The page-icon: URL for a page whose favicon Places has stored. Never
   * rejects; returns "" when no favicon is stored for the page or the lookup
   * fails.
   *
   * @param {string} url
   * @returns {Promise<string>}
   */
  static async #getFaviconURL(url) {
    try {
      const favicon = await lazy.PlacesUtils.favicons.getFaviconForPage(
        Services.io.newURI(url)
      );
      return favicon ? `page-icon:${url}` : "";
    } catch (e) {
      lazy.console.debug("getFaviconURL failed", url, e);
      return "";
    }
  }

  /**
   * The conversation's messages as they are sent to the model. They are stored
   * with full URLs, as chat messages are, and tokenized here under one
   * tokenizer, so a continued conversation's earlier turns share the token map
   * the reply is expanded with.
   *
   * @param {Conversation} conversation
   * @param {UrlTokenizer} urlTokenizer - The tokenizer for this request.
   * @returns {object[]} Messages in the chat-completions format.
   */
  static #tokenizedMessages(conversation, urlTokenizer) {
    return conversation.getMessagesInChatCompletionsFormat().map(message => {
      if (message.role == "system" || typeof message.content != "string") {
        return message;
      }
      const surface =
        message.role == "assistant"
          ? AITabSurface.parsePageConfig(message.content)
          : null;
      const content = surface
        ? JSON.stringify(
            AITabSurface.tokenizeSurfaceUrls(surface, urlTokenizer)
          )
        : urlTokenizer.tokenizeText(message.content);
      return { ...message, content };
    });
  }

  /**
   * Ask the model for a validated surface for the given source content, either
   * in a conversation of its own or as the next turn of `priorConversation`.
   * Returns the validated surface and the conversation that produced it on
   * success, or an object with an `error` string describing why generation
   * failed.
   *
   * @param {object} options Options, as detailed in the Tool specification for AITab
   * @param {string} [options.focus] Focus of page information.
   * @param {string} options.sourceText Page content separated by PAGE_BREAK_TOKEN
   * @param {string} [options.modifyInstructions] What to change about the
   *   surface `priorConversation` already produced.
   * @param {Conversation} [options.priorConversation] The conversation to
   *   continue; a fresh one is built when there is none.
   * @param {number} options.pageType One of AITAB_PAGE_TYPES, which picks the
   *   system prompt addendum if needed.
   * @param {AITabRow} [options.priorPage] The stored page being revised, whose
   *   checklist item ids the surface may keep.
   * @param {Set<string>|null} options.allowedLinks URLs the surface may link
   *   to, as expandSurfaceUrlTokens takes them.
   * @param {AbortSignal} [options.signal] - Cancels the generation.
   * @param {{charsRead: number, charsOut: number, retryReason: string}} options.stats -
   *   Filled in with the characters sent to and received from the model, and
   *   the error code of a reply that the model was asked to correct.
   * @returns {Promise<{surface: A2UISurface, conversation: Conversation}
   *   | {error: string}>}
   */
  static async #generateStructuredSurface({
    sourceText,
    focus,
    modifyInstructions,
    priorConversation,
    pageType,
    priorPage,
    allowedLinks,
    signal,
    stats,
  }) {
    try {
      const { env } = await AITabValidation.loadAssets();

      const { conversation, system, addendum, user } =
        await AITab.#resolvePromptSet(priorConversation, pageType);
      const isoTimestamp = lazy.getLocalIsoTime() ?? "";
      // The prompt wraps its checklist guidance in {#checklists}, so it
      // reaches the model only when this catalog has the property it names.
      const promptEnv = {
        locale: Services.locale.appLocale,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        todayDate: isoTimestamp.split("T")[0],
        checklists: !!env.catalog.components.List?.properties?.checklist,
      };
      // An upsert at index 0, so a continued conversation is re-pointed at
      // today's catalog rather than the one it was first generated against.
      // The system prompt can be rendered with an optional addendum containing
      // additional instructions for specific page types, like digests.
      conversation.setSystemMessage(
        lazy.renderPrompt(system, {
          ...promptEnv,
          schemas: AITab.#schemaText(env),
          pageTypeInstructions: addendum
            ? lazy.renderPrompt(addendum, promptEnv)
            : "",
        })
      );

      // A modification can arrive with nothing new to read. Rendering the
      // source-content template around an empty body would read as "the
      // sources are gone", so it is left out and only the instructions go in.
      const userParts = [];
      let charsRead = modifyInstructions?.length ?? 0;
      if (sourceText) {
        charsRead += sourceText.length + (focus?.length ?? 0);
        userParts.push(
          lazy.renderPrompt(user, {
            ...promptEnv,
            focus: focus ?? "",
            pageContent: sourceText,
          })
        );
      }
      if (modifyInstructions) {
        userParts.push(`${MODIFY_CONTENT_HEADING}\n\n${modifyInstructions}`);
      }
      if (!userParts.length) {
        return {
          error: "nothing was provided to change the page with",
          code: "nothing_to_change",
        };
      }
      conversation.addUserMessage(userParts.join(PAGE_BREAK));

      // URLs only reach the model as tokens, so any link it emits can be traced
      // back to a URL it was actually given.
      const urlTokenizer = new UrlTokenizer();
      let args = AITab.#tokenizedMessages(conversation, urlTokenizer);

      // Measured on the wire format, so this is the payload run() sends rather
      // than an estimate of it. Only a continued conversation can reach the
      // ceiling: a first generation is one capped turn against a fixed system
      // message.
      if (priorConversation) {
        const history = JSON.stringify(args);
        if (history.length > MAX_HISTORY_CHARS) {
          lazy.console.warn(
            `refusing to modify: history is ${history.length} chars`
          );
          return { error: HISTORY_LIMIT_ERROR, code: "history_limit" };
        }
      }

      if (signal?.aborted) {
        return CANCELED_RESULT;
      }

      stats.charsRead = charsRead;
      for (let retries = 0; ; retries++) {
        // An AbortSignal cannot be structured-cloned to the engine actor.
        // We pass it between functions in the calling process to identify
        // when it's aborted. When that happens, the engine sends a
        // cancellation message with a request ID so the backend
        // aborts the HTTP request to the model.
        const response = await conversation.run({
          args,
          token: await lazy.AuthProvider.getToken(),
          signal,
        });

        if (signal?.aborted) {
          return CANCELED_RESULT;
        }

        const text = response?.finalOutput?.trim();
        stats.charsOut += text?.length ?? 0;
        lazy.console.debug(
          `model returned ${text?.length || 0} chars`,
          text ? text.slice(0, 500) : response
        );
        if (!text) {
          return {
            error: "the model returned an empty response",
            code: "empty_response",
          };
        }

        // What is wrong with the reply, when the model can be asked to
        // correct it.
        let failureObject;
        const parsed = AITabSurface.parsePageConfig(text);
        if (!parsed) {
          lazy.console.error("model did not return valid JSON:", text);
          failureObject = {
            error: "the model did not return valid JSON",
            code: "invalid_json",
            errors: [{ message: AITab.#jsonSyntaxError(text) }],
          };
        } else if (parsed.error && typeof parsed.error == "string") {
          lazy.console.warn("Model returned response error", parsed.error);
          return {
            error: sanitizeUntrustedContent(parsed.error),
            code: "content_related",
          };
        } else {
          const surface = AITabSurface.repairValidations(
            AITabSurface.expandSurfaceUrlTokens(
              parsed,
              urlTokenizer,
              allowedLinks
            )
          );

          const result = AITabValidation.buildSurface(surface, env);
          if (result.ok) {
            // Before the surface is recorded below, so a revision sees the ids
            // it has to keep.
            lazy.assignChecklistItemIds(result.surface, priorPage);

            // Record what the model wrote, with its URLs expanded as the user
            // turn's are. `run()` does not add its own reply, and a later
            // modification continues this conversation to revise this
            // surface, so without this there would be nothing there to revise.
            conversation.addAssistantMessage(JSON.stringify(result.surface));

            lazy.console.debug("structured surface validated successfully");
            return { surface: result.surface, conversation };
          }

          lazy.console.error(
            "surface failed validation",
            result.errors,
            surface
          );
          failureObject = {
            error: "the generated page did not match the required format",
            code: "invalid_format",
            errors: result.errors,
          };
        }

        // A reply that stopped at the output limit of the model stops at the
        // same place on a second attempt, so that attempt is not made.
        const isCutOff = response.finishReason == "length";
        if (isCutOff || retries >= MAX_FORMAT_RETRIES) {
          return { error: failureObject.error, code: failureObject.code };
        }

        // Show the model its own reply and what is wrong with it, so that it
        // can correct the surface. The two messages go into this request only:
        // the conversation keeps the user turn and the surface that passes, so
        // a later modification does not carry the failed attempt.
        const correction = urlTokenizer.tokenizeText(
          AITab.#correctionRequest(failureObject.errors)
        );
        const retryArgs = [
          ...args,
          { role: "assistant", content: text },
          { role: "user", content: correction },
        ];

        // The correction request is held to the same ceiling as the history
        // it adds to. A modification that reaches it has no room left for
        // another turn; a first generation keeps its own error.
        const retryLength = JSON.stringify(retryArgs).length;
        if (retryLength > MAX_HISTORY_CHARS) {
          lazy.console.warn(
            `not asking for a correction: the request is ${retryLength} chars`
          );
          return priorConversation
            ? { error: HISTORY_LIMIT_ERROR, code: "history_limit" }
            : { error: failureObject.error, code: failureObject.code };
        }

        stats.charsRead += correction.length;
        stats.retryReason = failureObject.code;
        args = retryArgs;
        lazy.console.debug("asking the model to correct the surface");
      }
    } catch (error) {
      if (signal?.aborted) {
        return CANCELED_RESULT;
      }
      lazy.console.error("structured generation failed", error);
      return {
        cause: error,
        code: "generation_failed",
        error: `page generation failed: ${error?.message ?? error}`,
      };
    }
  }

  /**
   * The message that asks the model to correct a reply that is not valid JSON
   * or a surface that failed validation: a heading, the errors, then the
   * instruction.
   *
   * @param {ValidationError[]} errors - The errors buildSurface() returned, or
   *   one error that has the message of the JSON parser.
   * @returns {string}
   */
  static #correctionRequest(errors) {
    errors = AITab.#specificErrors(errors);
    const lines = errors.slice(0, MAX_RETRY_ERRORS).map(error => {
      const where = [
        error.component && `id "${error.component}"`,
        error.dataPath,
        error.instanceLocation,
      ].filter(Boolean);
      const description = String(error.message ?? error.error ?? "invalid");
      return `- ${[...where, description].join(": ")}`.slice(
        0,
        MAX_RETRY_ERROR_CHARS
      );
    });
    if (errors.length > lines.length) {
      lines.push(`- (${errors.length - lines.length} more errors)`);
    }
    return `${RETRY_CONTENT_HEADING}\n\n${lines.join("\n")}\n\n${RETRY_INSTRUCTION}`;
  }

  /**
   * The validation errors that name a problem the model can correct. For one
   * bad value, a JsonSchema validator also reports the keywords around it:
   * "$ref" and "properties" on the way to it, then "additionalProperties" and
   * a false schema for the property, because a property that fails its schema
   * is not counted as a known one. Those are dropped. A false schema with no
   * other error at its location is a property the schema does not have, and is
   * kept with a description that says so.
   *
   * @param {ValidationError[]} errors - The errors buildSurface() returned.
   * @returns {ValidationError[]}
   */
  static #specificErrors(errors) {
    const WRAPPERS = new Set([
      "properties",
      "additionalProperties",
      "false",
      "$ref",
    ]);
    const sameValue = (a, b) =>
      a.component === b.component && a.dataPath === b.dataPath;
    const specific = errors.filter(error => !WRAPPERS.has(error.keyword));
    for (const error of errors) {
      const at = error.instanceLocation;
      if (
        error.keyword == "false" &&
        !specific.some(
          other =>
            sameValue(other, error) &&
            (other.instanceLocation == at ||
              other.instanceLocation?.startsWith(`${at}/`))
        )
      ) {
        specific.push({ ...error, error: "this property is not allowed" });
      }
    }
    // Never an empty list: the surface did fail validation.
    return specific.length ? specific : errors;
  }

  /**
   * Load the aitab prompt templates and engine from Remote Settings. The
   * "ai-window-prompts" collection ships a packaged dump
   * (services/settings/dumps/main/ai-window-prompts.json), so the records are
   * always available — offline and on first run — without an in-tree fallback.
   * A genuine failure propagates and is surfaced as a generation error by the
   * caller.
   *
   * @param {Conversation} [existing] - Conversation to render the templates
   *   into, for a modification, which gets an aitab engine attached; a fresh
   *   one is built when there is none.
   * @param {number} pageType - One of AITAB_PAGE_TYPES.
   * @returns {Promise<PromptSet>}
   */
  static async #resolvePromptSet(existing, pageType) {
    let conversation = existing;
    if (conversation) {
      const { engine, parameters } = await lazy.buildEngineForFeature(
        lazy.MODEL_FEATURES.AITAB
      );
      conversation.engine = engine;
      conversation.parameters = parameters;
    } else {
      conversation = await lazy.buildConversation(lazy.MODEL_FEATURES.AITAB);
    }
    const [{ prompt: system }, addendum, { prompt: user }] = await Promise.all([
      lazy.loadPrompt(lazy.MODEL_FEATURES.AITAB, {
        module: "system-instructions",
      }),
      AITab.#loadSystemPromptAddendum(pageType),
      lazy.loadPrompt(lazy.MODEL_FEATURES.AITAB, { module: "user-data" }),
    ]);
    return { conversation, system, addendum, user };
  }

  /**
   * Load the optional system prompt addendum for a page type (see
   * AITabPageTypeDescriptor.systemPromptAddendum).
   *
   * @param {number} pageType - One of AITAB_PAGE_TYPES.
   * @returns {Promise<string>} The addendum template, or "" when the page type
   *   has none or no record exists for it.
   */
  static async #loadSystemPromptAddendum(pageType) {
    const module = getAITabPageType(pageType)?.systemPromptAddendum;
    if (!module) {
      return "";
    }
    try {
      const { prompt } = await lazy.loadPrompt(lazy.MODEL_FEATURES.AITAB, {
        module,
      });
      return prompt;
    } catch (error) {
      if (error?.clientReason !== "v2ModuleUnavailable") {
        throw error;
      }
      lazy.console.warn(`No ${module} prompt record; generating without it`);
      return "";
    }
  }

  /**
   * Serialize the catalog for a prompt's `{schemas}` placeholder: the shared
   * `$defs` once up front (the component schemas reference them), then each
   * component's property schema. Compact (no indentation). The natural-language
   * assembly rules live in the Remote Settings system-instructions prompt, not
   * here — this method injects catalog data only.
   *
   * @param {ValidationEnv} env
   * @returns {string}
   */
  static #schemaText(env) {
    const { catalog, names } = env;
    const parts = [];
    if (catalog.$defs) {
      parts.push(`=== $defs (shared) ===\n${JSON.stringify(catalog.$defs)}`);
    }
    for (const name of names) {
      parts.push(
        `=== ${name} ===\n${JSON.stringify(catalog.components[name])}`
      );
    }
    return parts.join("\n\n");
  }

  /**
   * Why the span that parsePageConfig() reads from `text` is not JSON, in the
   * words of the parser.
   *
   * @param {string} text
   * @returns {string}
   */
  static #jsonSyntaxError(text) {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start < 0 || end <= start) {
      return "the response has no JSON object";
    }
    try {
      JSON.parse(text.slice(start, end + 1));
    } catch (error) {
      return `the response is not valid JSON: ${error.message}`;
    }
    return "the response is not valid JSON";
  }

  /**
   * Turn a title into a lowercase kebab-case slug.
   *
   * @param {string} title
   * @returns {string}
   */
  static slugify(title) {
    const slug = title
      .slice(0, 60)
      .toLowerCase()
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    // A title with no ASCII alphanumerics at all (e.g. one written in Japanese)
    // slugs to the empty string, which is not a usable identifier.
    return slug || "aitab";
  }
}
