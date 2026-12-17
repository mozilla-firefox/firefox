/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * @import { AITabContext, AITabResult } from "moz-src:///browser/components/aiwindow/models/aitab/AITab.sys.mjs"
 */

import { Tool } from "moz-src:///browser/components/aiwindow/models/tools/Tool.sys.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  AIStorage: "moz-src:///toolkit/components/ai/AIStorage.sys.mjs",
  AITab: "moz-src:///browser/components/aiwindow/models/aitab/AITab.sys.mjs",
  AITabStore:
    "moz-src:///browser/components/aiwindow/ui/modules/AITabStore.sys.mjs",
  getHeadingFont:
    "moz-src:///browser/components/aiwindow/ui/modules/AITabHeadingFont.sys.mjs",
  getSmartPageName:
    "chrome://browser/content/aiwindow/modules/TrustedInternalURLs.mjs",
  sanitizeUntrustedContent:
    "moz-src:///browser/components/aiwindow/models/ChatUtils.sys.mjs",
  SmartWindowAvailability:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartWindowAvailability.sys.mjs",
  UI_TYPES: "moz-src:///browser/components/aiwindow/ui/modules/ToolUI.sys.mjs",
  console: () =>
    console.createInstance({
      logModule: "Conversation",
      maxLogLevelPref: "browser.smartwindow.conversation.logLevel",
    }),
});

const NAME = "generate_page";

/**
 * Stores a generated page. A new page gets a slug of its own and belongs to
 * `conversation`; a modification is written as the next version of the slug it
 * revised, keeps the chat that owns it, and the versions it replaces are
 * dropped: only one is kept for now. When ai: storage is enabled, the page
 * is also written as the AITab document of its ai: origin.
 *
 * @param {AITabResult} result - From AITab.generateAITab.
 * @param {ChatConversation} conversation - The chat that asked for the page.
 * @param {boolean} isModification - Whether `result` revises a stored page.
 * @returns {Promise<{uuid: string, convId: string, toolConvId: ?string,
 *   slug: string, version: number, pageType: number, title: string,
 *   createdAt: number, updatedAt: number, context: AITabContext,
 *   components: AITabResult, localState: ?object}>}
 *   The row that was written: `uuid` identifies this one version, `slug` the
 *   page across every version of it.
 */
async function persistAITabPage(
  { metadata, surface },
  conversation,
  isModification
) {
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

  const stored = isModification
    ? await lazy.AITabStore.edit(page)
    : await lazy.AITabStore.create(page);

  if (isModification) {
    // Nothing loads an older version yet, so keeping them would leave behind a
    // full copy of the page once per revision. Best-effort: the version just
    // written is already the one that resolves by slug, so a failed prune
    // leaves a stale row rather than a broken page.
    await lazy.AITabStore.deleteVersionsBefore(
      stored.slug,
      stored.version
    ).catch(e =>
      lazy.console.error("[Tool] aiTab could not prune old versions", e.message)
    );
  }

  if (!isModification) {
    await lazy.AIStorage.clear(stored.slug).catch(e =>
      lazy.console.error(
        "[Tool] aiTab could not clear the ai: origin",
        e.message
      )
    );
  }

  await lazy.AIStorage.putPage(stored.slug, {
    title: page.title,
    components: page.components,
  }).catch(e =>
    lazy.console.error("[Tool] aiTab could not store the page", e.message)
  );

  return stored;
}

/**
 * How a generate_aitab call was requested, for telemetry.
 *
 * @param {ChatConversation} conversation
 * @param {boolean} isEdit - Whether the call modifies an existing page, which
 *   the tab menus never ask for.
 * @returns {"tab_list"|"tab_group"|"fxms"|"chat"|"chat_followup"}
 */
function getAITabInitiator(conversation, isEdit) {
  if (!isEdit && conversation.aitabSource) {
    return conversation.aitabSource;
  }
  return conversation.lastSubmitType == "follow-up" ? "chat_followup" : "chat";
}

const INTERNAL_ERROR_GUIDANCE =
  "Please surface to the user that there was an internal error, but the user " +
  "may try again.";

// What the chat model should do next for each AITab error code. Codes not
// listed are internal failures.
const AITAB_ERROR_GUIDANCE = Object.freeze({
  content_related: "Please surface the error to the user.",
  no_content:
    "Call the tool again with the pages or content to build from, or ask the " +
    "user what the page should be about.",
  nothing_to_change:
    "Call the tool again with modify_instructions describing the change, or " +
    "ask the user what they would like changed.",
  page_not_editable:
    "Tell the user this page cannot be edited, and offer to generate a new " +
    "page from the same sources instead. Do not try to modify it again.",
  page_not_found:
    "Use the slug from an earlier successful page result in this " +
    "conversation. If there is none, do not guess; create a new page instead " +
    "or ask the user which page they mean.",
  conversation_unavailable:
    "Tell the user this page can no longer be edited, and offer to generate " +
    "a new page from the same sources.",
  history_limit:
    "Tell the user this page has reached its edit limit, and offer to " +
    "generate a new page instead. Do not try to modify it again.",
  pages_unreadable:
    "Tell the user the pages could not be read and suggest trying different " +
    "pages. Do not retry with the same pages.",
  pages_access_denied:
    "Tell the user the pages were blocked to protect their private data.",
  canceled:
    "The user canceled page generation. Do not try again unless they ask.",
});

/**
 * Whether the modify_slug field in the tool params is configured
 * for an AITab modification
 *
 * @param {string} modify_slug
 *
 * @returns {boolean}
 */
export function isAITabModification(modify_slug) {
  return typeof modify_slug == "string" && !!modify_slug.trim();
}

/**
 * @param {object} toolParams
 * @param {string[]} [toolParams.url_list]
 * @param {string} [toolParams.focus]
 * @param {string} [toolParams.raw_content]
 * @param {string} [toolParams.modify_slug]
 * @param {string} [toolParams.modify_instructions]
 * @param {ChatConversation} conversation
 * @param {AbortSignal} [signal] - Cancels in-flight page extractions.
 * @param {object} [options]
 * @param {number} [options.pageType] - One of AITAB_PAGE_TYPES for a new
 *   page; a modification keeps the type of the page it modifies.
 * @returns {Promise<
 *   {success: true,
 *    toolResult: {message: string, page: {slug: string}},
 *    uiData?: {uiType: "aitab",
 *      properties: {state: "choose", viewerURL: string, title: string}}} |
 *   {success: false, toolResult: string}
 * >} The model response on success, plus UI data for a new page (a
 *   modification has none), or an error message on failure.
 */
export async function createAITab(
  { url_list, focus, raw_content, modify_slug, modify_instructions },
  conversation,
  signal,
  { pageType } = {}
) {
  lazy.console.log(
    "[Tool] aiTab",
    JSON.stringify({ url_list, focus, modify_slug })
  );
  // Fetch the heading font while the page generates, so it is usually
  // installed by the time the page opens.
  lazy
    .getHeadingFont()
    .catch(error =>
      lazy.console.error("[Tool] Failed to prefetch the heading font", error)
    );
  // Whether this call revises an existing page or writes a new one, so every
  // message the model gets back names what actually happened.
  // Matches how generateAITab reads modify_slug, so a blank one is a create.
  const isModification = isAITabModification(modify_slug);
  const action = isModification ? "updated" : "created";
  const result = await lazy.AITab.generateAITab(
    {
      urlList: lazy.AITab.selectContextUrls(url_list),
      focus,
      rawContent: raw_content,
      modifySlug: modify_slug,
      modifyInstructions: modify_instructions,
      pageType,
      howInitiated: getAITabInitiator(conversation, isModification),
      signal,
    },
    conversation
  );
  if (result.error) {
    const guidance =
      AITAB_ERROR_GUIDANCE[result.code] ?? INTERNAL_ERROR_GUIDANCE;
    // The page's type rules out any modification, so there is no "could not
    // be updated" to report: the request itself was never possible.
    const message =
      result.code == "page_not_editable"
        ? result.error
        : `The page could not be ${action}: ${result.error}`;
    return {
      success: false,
      toolResult: `${message}. ${guidance}`,
    };
  }

  // The UI opens the page from its stored slug, so a page that never reached
  // the database would leave the user with a link that resolves to nothing.
  let stored;
  try {
    stored = await persistAITabPage(result, conversation, isModification);
  } catch (e) {
    lazy.console.error("[Tool] Failed to persist page", e.message);
    return {
      success: false,
      toolResult:
        `The page could not be ${action}: it could not be saved. ` +
        "Tell the user the page could not be saved. Do not try again.",
    };
  }

  const deniedNote = result.deniedUrls?.length
    ? " Access to some URLs was blocked."
    : "";

  // If the thumbnail isn't cached, capture can make an anonymous,
  // externally visible request even when both privateData and
  // untrustedInput are set. The model chooses whether to include an image.
  // Capture requires an exact match to an HTTP(S) og:image URL Firefox
  // already recorded for one of this AITab's sources, so the model cannot
  // rewrite the request URL.
  if (!signal?.aborted) {
    lazy.AITab.capturePageThumbnails(
      result.surface,
      result.metadata.context.urlsUsed
    ).catch(error =>
      lazy.console.warn("[Tool] Could not prepare Smart Page thumbnails", error)
    );
  }

  // slug addresses the page in its URL and is shared by every version, and
  // is what modify_slug takes to revise this page on a later turn. Lets a
  // later turn find this page from the conversation's tool messages.
  const page = { slug: stored.slug };

  if (isModification) {
    return {
      success: true,
      toolResult: { message: `The page was modified.${deniedNote}`, page },
    };
  }

  const viewerURL = lazy.AITab.buildViewerURL(stored.slug);

  // Mark the viewer URL as seen so the chat renders it as a trusted, labeled
  // link. An about:smartpage URL that was never seen is not trusted, so a page
  // name the model invented cannot be presented as a real page.
  conversation.addSeenUrls([viewerURL]);
  // Register the URL as a token so the model echoes the token and cannot alter
  // the slug; expandUrlTokens restores the exact URL when rendering the
  // assistant's reply.
  const token = conversation.convertUrlToToken(viewerURL);
  // Model output re-entering the prompt, so cap the length. Brackets would
  // break out of the markdown link text and expose the URL.
  const title = lazy
    .sanitizeUntrustedContent(
      result.metadata?.title || "the page",
      true // truncateOnly: the link label must stay readable.
    )
    .replace(/[[\]]/g, "");

  return {
    success: true,
    toolResult: {
      message:
        "The page was created. Link the user to it as " +
        `[${title}](§url_token: ${token}§).${deniedNote}`,
      page,
    },
    uiData: {
      uiType: lazy.UI_TYPES.AITAB,
      properties: { state: "choose", viewerURL, title },
    },
  };
}

/**
 * Reloads the selected tab of the chat's window when it shows the page with
 * `slug`, so a modified page displays its new version.
 *
 * @param {BrowsingContext} [browsingContext]
 * @param {string} slug
 */
function reloadSelectedSmartPage(browsingContext, slug) {
  const browser = browsingContext?.topChromeWindow?.gBrowser?.selectedBrowser;
  const url = browser?.currentURI && URL.parse(browser.currentURI.spec);
  if (lazy.getSmartPageName(url) === slug) {
    browser.reload();
  }
}

/**
 * Designs a Smart Page from the user's content, or revises one it generated.
 */
class GeneratePageToolImpl extends Tool {
  name = NAME;

  isAvailable() {
    return lazy.SmartWindowAvailability.isAvailable("aitab");
  }

  description =
    "Design a custom web page with user content, or revise a page an " +
    "earlier call generated by naming it in modify_slug.";

  parameters = {
    type: "object",
    properties: {
      focus: {
        type: "string",
        description:
          "The focus on what information the user wants in the generated page.",
      },
      url_list: {
        type: "array",
        items: {
          type: "string",
          description:
            "A URL token formatted as §url_token: DOMAIN_TLD_PATH_n§. Do NOT " +
            "fabricate tokens. Only use tokens from user messages and tool " +
            "results such as searching open tabs.",
        },
        description: "List of URL tokens to fetch content from",
      },
      raw_content: {
        type: "string",
        description:
          "Content to use directly when generating or modifying a page, " +
          "such as text from search results or other tools. URLs appearing " +
          "in this block will not be fetched but should be in " +
          "§url_token: DOMAIN_TLD_PATH_n§ format. A URL's page content is " +
          "only read when the URL is also in the url_list field.",
      },
      modify_slug: {
        type: "string",
        description:
          "Slug of the page to modify, in lowercase slug format. Only use " +
          "a slug an earlier generate_page result reported, and omit it " +
          "entirely to create a new page.",
      },
      modify_instructions: {
        type: "string",
        description:
          "A description of what needs to be changed. URL additions that " +
          "require content to be read must also be included in the " +
          "url_list field",
      },
    },
  };

  /**
   * Attaches the page's card when a new page was created, and reloads the
   * selected tab when it shows a page that was modified.
   *
   * @param {object} params
   * @param {ToolInvocation} invocation
   * @returns {Promise<{ result: object|string, ui?: object, endsTurn?: true }>}
   *   Ends the turn when the card is shown.
   */
  async run(params, { conversation, signal, browsingContext }) {
    const { success, toolResult, uiData } = await createAITab(
      params,
      conversation,
      signal
    );
    if (uiData) {
      return { result: toolResult, ui: uiData, endsTurn: true };
    }
    if (success) {
      reloadSelectedSmartPage(browsingContext, toolResult.page.slug);
    }
    return { result: toolResult };
  }

  uiArgs(params) {
    return { modify_slug: params.modify_slug };
  }

  actionLog = {
    label: (body, args) => {
      if (!body?.page) {
        return {
          l10nId: isAITabModification(args?.modify_slug)
            ? "smartwindow-aitab-updating-an-aitab-failed"
            : "smartwindow-aitab-creating-an-aitab-failed",
        };
      }
      return {
        l10nId: isAITabModification(args?.modify_slug)
          ? "smartwindow-aitab-updated-an-aitab"
          : "smartwindow-aitab-created-an-aitab",
      };
    },
    pendingLabel: args => ({
      l10nId: isAITabModification(args?.modify_slug)
        ? "smartwindow-aitab-updating"
        : "smartwindow-aitab-creating",
    }),
  };
}

export const GeneratePageTool = new GeneratePageToolImpl();
