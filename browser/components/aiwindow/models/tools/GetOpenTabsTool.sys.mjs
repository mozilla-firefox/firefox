/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * @import { TabInfo } from "moz-src:///browser/components/aiwindow/models/TabUtils.sys.mjs"
 * @import { ToolInvocation } from "moz-src:///browser/components/aiwindow/models/tools/Tool.sys.mjs"
 */

import { Tool } from "moz-src:///browser/components/aiwindow/models/tools/Tool.sys.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = XPCOMUtils.declareLazy({
  AIWindow:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindow.sys.mjs",
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  CountVectorizer: "chrome://global/content/ml/NLPUtils.sys.mjs",
  cosSim: "chrome://global/content/ml/NLPUtils.sys.mjs",
  embeddingsGeneratorFactory:
    "chrome://global/content/ml/EmbeddingsGenerator.sys.mjs",
  getTabList: "moz-src:///browser/components/aiwindow/models/TabUtils.sys.mjs",
  MAX_TABS: "moz-src:///browser/components/aiwindow/models/TabUtils.sys.mjs",
  PrivateBrowsingUtils: "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
  SessionStore:
    "moz-src:///browser/components/sessionstore/SessionStore.sys.mjs",
  SmartTabGroupingManager:
    "moz-src:///browser/components/tabbrowser/SmartTabGrouping.sys.mjs",
  tokenizer: () => new lazy.CountVectorizer(),
  embeddingsGenerator: () => lazy.embeddingsGeneratorFactory.forGeneral(),
  console: () =>
    console.createInstance({
      logModule: "Conversation",
      maxLogLevelPref: "browser.smartwindow.conversation.logLevel",
    }),
});

const NAME = "get_open_tabs";

const KEYWORD_WEIGHT = 0.3; // 0 = pure embedding, 1 = pure lexical

async function embedTexts(texts, options) {
  const result = await lazy.embeddingsGenerator.embedMany(texts, options);
  return result.output || result;
}

function keywordRecall(topicTokens, titleTokens) {
  if (topicTokens.size == 0) {
    return 0;
  }
  let hits = 0;
  for (const token of topicTokens) {
    if (titleTokens.has(token)) {
      hits++;
    }
  }

  return hits / topicTokens.size;
}

// this exists only to make writing tests easier
export const _embeddingFunctions = { embedTexts, keywordRecall };

/**
 * @typedef {object} WindowTabCount
 * @property {string|null} windowId - SessionStore ID of the browser window.
 * @property {boolean} isSmartWindow - Whether the window is a Smart Window.
 * @property {number} tabCount - Number of open tabs in the window.
 */

/**
 * @typedef {object} OpenTabsResult
 * @property {number} totalTabCount - Open tabs across all windows in `windows`.
 * @property {Array<WindowTabCount>} windows - Tab count of each open window.
 * @property {Array<TabInfo>} tabs - Tabs described to the model.
 */

/**
 * Counts the open tabs in every non-private browser window, including tabs
 * getTabList never describes. Only counts leave this function, so windows whose
 * tabs are not listed expose nothing beyond their size.
 *
 * @returns {Array<WindowTabCount>}
 */
function getWindowTabCounts() {
  /** @type {Array<WindowTabCount>} */
  const windows = [];

  for (const win of lazy.BrowserWindowTracker.orderedWindows) {
    if (
      win.closed ||
      !win.gBrowser ||
      !win.toolbar.visible ||
      win.document.documentElement.hasAttribute("taskbartab") ||
      lazy.PrivateBrowsingUtils.isWindowPrivate(win)
    ) {
      continue;
    }

    windows.push({
      windowId: lazy.SessionStore.getWindowId(win),
      isSmartWindow: lazy.AIWindow.isAIWindowActive(win),
      tabCount: win.gBrowser.nonHiddenTabs.length,
    });
  }

  return windows;
}

/**
 * Returns the user's latest open tabs, or the ones most similar to a topic.
 */
class GetOpenTabsToolImpl extends Tool {
  name = NAME;

  get description() {
    return (
      `Return up to ${lazy.MAX_TABS} of the user's open tabs. ` +
      "Default behavior is to retrieve tabs ordered by most " +
      `recently viewed. If 'topic' is specified, ` +
      "the tabs whose titles are most similar to the topic are returned " +
      "instead, ordered by similarity. Tabs sharing a `windowId` are in the " +
      "same browser window. `tabs` leaves out some open tabs (such as new " +
      "tab and internal pages) and is capped, so to answer how many tabs are " +
      "open use `totalTabCount` and the per-window `tabCount` in `windows`, " +
      "never the length of `tabs`."
    );
  }

  parameters = {
    type: "object",
    properties: {
      topic: {
        type: "string",
        description:
          "Optional. Ranks tabs by similarity between tab metadata and this " +
          "value. ",
      },
    },
  };

  /**
   * Tabs are sorted by most recently accessed and limited to MAX_TABS results.
   * Only includes tabs with http/https URLs.
   *
   * @param {object} params
   * @param {string} [params.topic] - If specified, tabs are ranked by
   *   similarity between the topic and each tab's title.
   * @param {ToolInvocation} invocation
   * @returns {Promise<{ result: OpenTabsResult }>}
   */
  async run({ topic = "" }, { conversation }) {
    // No security check needed. The security checks prevent data exfiltration,
    // which requires external communication. This tool makes no external requests.

    const startTime = ChromeUtils.now();

    // Max number of tabs to rank by semantic similarity to topic (safeguard to
    // avoid embedding hundreds of tabs)
    const maxRankTabs = 5 * lazy.MAX_TABS;
    const tabs = lazy.getTabList(topic ? maxRankTabs : lazy.MAX_TABS);

    if (topic) {
      const rankStart = ChromeUtils.now(); // for profiling topic-based ranking
      try {
        const titles = tabs.map(t =>
          lazy.SmartTabGroupingManager.preprocessText(t.title || "")
        );
        const [topicEmbedding, ...titleEmbeddings] =
          await _embeddingFunctions.embedTexts([topic, ...titles], {
            purpose: "tool-open-tabs:index-and-query",
          });

        const topicTokens = new Set(lazy.tokenizer.tokenize(topic));

        const scored = tabs.map((tab, i) => {
          // rescale cosine similarity to 0 - 1 to match keyword recall scale
          const dense =
            (lazy.cosSim(topicEmbedding, titleEmbeddings[i]) + 1) / 2;
          const titleTokens = new Set(lazy.tokenizer.tokenize(titles[i]));
          const sparse = _embeddingFunctions.keywordRecall(
            topicTokens,
            titleTokens
          );
          return {
            tab,
            score: (1 - KEYWORD_WEIGHT) * dense + KEYWORD_WEIGHT * sparse,
          };
        });
        scored.sort((a, b) => b.score - a.score);
        tabs.length = 0;
        tabs.push(...scored.map(s => s.tab));

        ChromeUtils.addProfilerMarker(
          "SmartWindow",
          { startTime: rankStart },
          `Tool:get_open_tabs:rank(n=${tabs.length})`
        );
      } catch (e) {
        lazy.console.warn("[Tool] getOpenTabs topic embedding failed", e);
      }
    }

    const recentTabs = tabs.slice(0, lazy.MAX_TABS);
    const windows = getWindowTabCounts();

    // Tab titles are truncated to 100 characters and therefore not expected to
    // contain enough untrusted data for a prompt injection attack.
    conversation.securityProperties.setPrivateData();
    lazy.console.log("[Tool] getOpenTabs", recentTabs);

    conversation.addSeenUrls(recentTabs.map(({ url }) => url));

    ChromeUtils.addProfilerMarker(
      "SmartWindow",
      { startTime },
      `Tool:get_open_tabs(${recentTabs.length})`
    );

    return {
      result: {
        totalTabCount: windows.reduce((sum, w) => sum + w.tabCount, 0),
        windows,
        tabs: recentTabs,
      },
    };
  }

  actionLog = {
    label: { l10nId: "action-log-searched-open-tabs" },
    pendingLabel: { l10nId: "action-log-searching-tabs" },
    // Tool results saved in older conversations are a bare array of tabs.
    chips: body =>
      ((Array.isArray(body) ? body : body?.tabs) ?? []).map(tab => ({
        url: tab.url,
        label: tab.title,
      })),
  };
}

export const GetOpenTabsTool = new GetOpenTabsToolImpl();
