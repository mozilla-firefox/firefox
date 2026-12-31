/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * Local actions: what fits the page, found on the device, so showing them
 * sends nothing.
 */

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import {
  ACTION_TYPES,
  actionLabel,
  jumpAction,
  makeSmartPage,
  SMART_PAGE_ACTION,
  smartPageSuggestion,
  watchSuggestion,
} from "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsCatalog.sys.mjs";
import { formatPrice } from "moz-src:///browser/components/aiwindow/ui/modules/PageFacts.sys.mjs";
import { KINDS } from "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsKinds.sys.mjs";
import {
  pageDocumentKey,
  pageInfo,
} from "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsPageInfo.sys.mjs";

/**
 * @import { PageInfo } from "moz-src:///browser/components/aiwindow/ui/modules/PageFacts.sys.mjs"
 * @import { ToolbarAction } from "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsCatalog.sys.mjs"
 */

const lazy = XPCOMUtils.declareLazy({
  AITab: "moz-src:///browser/components/aiwindow/models/aitab/AITab.sys.mjs",
  AIWindowUI:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindowUI.sys.mjs",
  AutoTabGroupingSuggestions:
    "moz-src:///browser/components/aiwindow/ui/modules/AutoTabGroupingSuggestions.sys.mjs",
  BrowserUtils: "resource://gre/modules/BrowserUtils.sys.mjs",
  JourneyManager:
    "moz-src:///browser/components/aiwindow/models/memories/journeys/JourneyManager.sys.mjs",
  parsePrefList:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsSuggestions.sys.mjs",
  ResumeActivity:
    "moz-src:///browser/components/aiwindow/ui/modules/ResumeActivity.sys.mjs",
  SearchService: "moz-src:///toolkit/components/search/SearchService.sys.mjs",
  SmartWindowAvailability:
    "moz-src:///browser/components/aiwindow/ui/modules/SmartWindowAvailability.sys.mjs",
  tabManagementService:
    "moz-src:///browser/components/aiwindow/ui/modules/TabManagementService.sys.mjs",
  console: () =>
    console.createInstance({
      logModule: "SmartActionsLocal",
      maxLogLevelPref: "browser.smartwindow.actionsToolbar.logLevel",
    }),
  // Page kinds a rollout turned off, whose pages get no actions of their kind.
  blockedKinds: {
    pref: "browser.smartwindow.actionsToolbar.blockedKinds",
    transform: value => lazy.parsePrefList(value),
  },
  memoriesFromConversation: {
    pref: "browser.smartwindow.memories.generateFromConversation",
  },
  memoriesFromHistory: {
    pref: "browser.smartwindow.memories.generateFromHistory",
  },
  minTabsPerGroup: {
    pref: "browser.smartwindow.autoTabGrouping.minTabsPerGroup",
  },
});

/**
 * The journey matching each browser's page, by the document it matched for.
 *
 * @type {WeakMap<MozBrowser, {
 *   key: string, journey: ?object,
 *   previewIcons?: Array<{iconSrc: string}>
 * }>}
 */
const pageJourneys = new WeakMap();

/**
 * @param {MozBrowser} browser
 * @param {(browser: MozBrowser) => void} onChange - As for localActions.
 * @returns {PageInfo} What the page declares, or nothing for a turned-off kind.
 */
function kindInfo(browser, onChange) {
  const info = pageInfo(browser, onChange);
  return lazy.blockedKinds.has(info.kind) ? {} : info;
}

/**
 * @returns {boolean} Whether the toolbar offers to pick up a journey matching
 *   the page, which needs memories and the resume activity feature.
 */
export function offersJourneys() {
  return (
    (lazy.memoriesFromConversation || lazy.memoriesFromHistory) &&
    lazy.ResumeActivity.enabled
  );
}

/**
 * @param {MozBrowser} browser
 * @param {(browser: MozBrowser) => void} onChange - Called once a journey
 *   matches the page, which takes a history lookup.
 * @returns {?ToolbarAction} Picks up the journey the page belongs to, in the
 *   sidebar.
 */
function journeyAction(browser, onChange) {
  if (!offersJourneys()) {
    return null;
  }
  const win = browser.documentGlobal;
  const tab = win.gBrowser.getTabForBrowser(browser);
  const key = pageDocumentKey(browser);
  let entry = pageJourneys.get(browser);
  if (entry?.key !== key) {
    entry = { journey: null, key };
    pageJourneys.set(browser, entry);
    lazy.JourneyManager.matchJourneyForUrls(
      [browser.currentURI.specIgnoringRef],
      { excludeIds: lazy.ResumeActivity.getJourneysResumedIn(tab) }
    )
      .then(journey => {
        if (journey && pageJourneys.get(browser) === entry) {
          entry.journey = journey;
          entry.previewIcons =
            lazy.ResumeActivity.journeyStarter(journey).previewIcons;
          onChange(browser);
        }
      })
      .catch(error => lazy.console.error("Failed to match a journey:", error));
  }
  const { journey } = entry;
  if (!journey || lazy.ResumeActivity.isJourneyHidden(journey.memory.id, tab)) {
    return null;
  }
  return {
    iconSrc: "chrome://browser/skin/history.svg",
    l10nArgs: {
      count: journey.content.previewTabs.length,
      headline: journey.content.headline,
    },
    l10nId: "smart-actions-resume-journey",
    label: journey.content.headline,
    previewIcons: entry.previewIcons,
    run: async () => ({
      chat_id: await lazy.AIWindowUI.resumeJourneyInSidebar(win, journey),
    }),
    telemetry: { tab_count: journey.content.previewTabs.length },
    type: "resume",
  };
}

/**
 * @param {MozBrowser} browser
 * @param {PageInfo} info
 * @returns {?ToolbarAction} Opens the monitor create form on a page that
 *   changes over time.
 */
function watchAction(browser, info) {
  const win = browser.documentGlobal;
  if (!ACTION_TYPES.watch.available(win)) {
    return null;
  }
  const [l10nId, conditionId, l10nArgs] = KINDS[info.kind]?.watch?.(info) || [];
  return l10nId && watchSuggestion(win, { conditionId, l10nArgs, l10nId });
}

/**
 * @param {ChromeWindow} win
 * @param {string} kind
 * @param {(browser: MozBrowser) => void} onChange - As for localActions.
 * @returns {Map<MozBrowser, PageInfo>} The window's pages of that kind.
 */
function sameKindPages(win, kind, onChange) {
  const pages = new Map();
  for (const tab of win.gBrowser.tabs) {
    if (!tab.closing) {
      const info = pageInfo(tab.linkedBrowser, onChange);
      if (info.kind == kind) {
        pages.set(tab.linkedBrowser, info);
      }
    }
  }
  return pages;
}

/**
 * @param {PageInfo} info
 * @returns {boolean} Whether its kind's open pages can be compared or grouped.
 */
function comparesTabs({ kind }) {
  return !!(KINDS[kind]?.compare || KINDS[kind]?.group);
}

/**
 * @param {MozBrowser} browser
 * @param {Map<MozBrowser, PageInfo>} pages - Open pages of its kind.
 * @returns {?MozTabbrowserTab[]} The tabs tab grouping can take that show
 *   pages of its kind, when there are enough of them and the page's tab is
 *   one.
 */
function relatedTabs(browser, pages) {
  const tabs = lazy.AutoTabGroupingSuggestions.getCandidateTabs(
    browser.documentGlobal
  ).filter(tab => pages.has(tab.linkedBrowser));
  return tabs.length >= Math.max(2, lazy.minTabsPerGroup) &&
    tabs.some(tab => tab.linkedBrowser == browser)
    ? tabs
    : null;
}

/**
 * @param {MozBrowser} browser
 * @param {PageInfo} info
 * @param {Map<MozBrowser, PageInfo>} pages - Open pages of its kind.
 * @param {(browser: MozBrowser) => void} onChange - As for localActions.
 * @returns {?ToolbarAction} Groups the tabs related to the page.
 */
function groupAction(browser, info, pages, onChange) {
  const tabs = relatedTabs(browser, pages);
  if (!tabs) {
    return null;
  }
  // The most specific name the tabs share, like a product line, then a brand.
  const shared = ["line", "brand", "by", "city"].find(
    fact =>
      info[fact] &&
      tabs.every(tab => pages.get(tab.linkedBrowser)[fact] == info[fact])
  );
  const name = info[shared];
  const { group } = KINDS[info.kind];
  if (!name && !group) {
    return null;
  }
  const win = browser.documentGlobal;
  return {
    type: "group",
    ...(name
      ? { l10nArgs: { name }, l10nId: "smart-actions-group-named" }
      : { l10nId: group }),
    iconSrc: "chrome://browser/skin/grid-sparkle.svg",
    run: async () => {
      if (win.closed) {
        return null;
      }
      // The tabs can change while the button shows.
      const currentPages = new Map(
        [...sameKindPages(win, info.kind, onChange)].filter(
          ([, page]) => !shared || page[shared] == name
        )
      );
      const current = relatedTabs(browser, currentPages);
      if (!current) {
        return null;
      }
      // Unnamed until the model names it for what the tabs share.
      const created = await lazy.tabManagementService.createTabGroup({
        label: "",
        tabs: current,
        window: win,
      });
      if (!created.success) {
        throw created.cause ?? new Error(created.error);
      }
      const { id, tabCount } = created.group;
      // The model can take a while, and the click doesn't wait for its name.
      nameNewGroup(win.gBrowser.getTabGroupById(id), name).catch(error =>
        lazy.console.error("Failed to name a tab group:", error)
      );
      return { group_id: id, tab_count: tabCount };
    },
    telemetry: { tab_count: tabs.length },
  };
}

/**
 * @param {MozTabbrowserTabGroup} group
 * @param {string} [name] - What its tabs share, for when the model has no name.
 */
async function nameNewGroup(group, name) {
  const label =
    (await lazy.AutoTabGroupingSuggestions.nameGroup(group).catch(() => "")) ||
    name ||
    (await group.ownerDocument.l10n.formatValue("smart-actions-group-name"));
  // Unless the user named it first.
  if (group.isConnected && !group.label) {
    group.label = label;
  }
}

/**
 * @param {nsIURI} uri
 * @returns {string} Its site, like amazon.com for www.amazon.com.
 */
function siteName(uri) {
  return lazy.BrowserUtils.formatURIForDisplay(uri, { onlyBaseDomain: true });
}

/**
 * @param {MozBrowser[]} browsers
 * @returns {string[]} Each page once, at its tab's exact address.
 */
function pageUrls(browsers) {
  return [
    ...new Map(
      browsers.map(({ currentURI }) => [
        currentURI.specIgnoringRef,
        currentURI.spec,
      ])
    ).values(),
  ];
}

/**
 * @param {MozBrowser} browser
 * @param {PageInfo} info
 * @param {Map<MozBrowser, PageInfo>} pages - Open pages of its kind.
 * @param {(browser: MozBrowser) => void} onChange - As for localActions.
 * @returns {?ToolbarAction} A Smart Page comparing the open pages of its kind.
 */
function compareAction(browser, info, pages, onChange) {
  const win = browser.documentGlobal;
  const browsers = [...pages.keys()];
  const count = lazy.AITab.selectContextUrls(pageUrls(browsers)).length;
  if (count < 2) {
    return null;
  }
  const others = browsers.filter(candidate => candidate != browser);
  const other = count == 2 && others.length == 1 && others[0];
  const otherInfo = pages.get(other);
  let name = otherInfo?.brand != info.brand && otherInfo?.brand;
  if (!name && otherInfo && otherInfo.line != info.line) {
    name = otherInfo.line;
  }
  // The site comes from the address, so it's named even with nothing
  // declared, like on a store's page.
  const site = other && siteName(other.currentURI);
  if (!name && site != siteName(browser.currentURI)) {
    name = site;
  }
  const price = otherInfo?.price;
  let l10n = { l10nArgs: { count }, l10nId: "smart-actions-compare" };
  if (name) {
    l10n = price
      ? {
          l10nArgs: { name, price: formatPrice(price) },
          l10nId: "smart-actions-compare-with-price",
        }
      : { l10nArgs: { name }, l10nId: "smart-actions-compare-with" };
  }
  return {
    ...SMART_PAGE_ACTION,
    ...l10n,
    // The tabs can change while the button shows the same count.
    run: async () =>
      makeSmartPage(
        win,
        pageUrls([...sameKindPages(win, info.kind, onChange).keys()]),
        { title: await actionLabel(win.document, l10n) }
      ),
    telemetry: { tab_count: count },
  };
}

/**
 * @param {MozBrowser} browser
 * @param {PageInfo} info
 * @returns {?ToolbarAction} The Smart Page suited to this page's kind.
 */
function smartPageAction(browser, info) {
  const [l10nId, focusId, l10nArgs] = KINDS[info.kind]?.smartPage?.(info) || [];
  return (
    l10nId &&
    smartPageSuggestion(browser.documentGlobal, { focusId, l10nArgs, l10nId })
  );
}

/**
 * @param {MozBrowser} browser
 * @returns {?ToolbarAction} Goes back to the search results this tab came
 *   from, when they are more than one page back.
 */
function backToResultsAction(browser) {
  const history = browser.browsingContext.sessionHistory;
  const entry = index => history.getEntryAtIndex(index);
  const isResults = index =>
    !!lazy.SearchService.parseSubmissionURL(entry(index).URI.spec)?.terms;
  const samePage = (a, b) =>
    a.sharesDocumentWith(b) && a.URI.specIgnoringRef == b.URI.specIgnoringRef;
  // The latest entry of each page back from this one, so that following the
  // page's own #anchors doesn't count as going to other pages.
  const pages = [];
  for (let index = history.index; index >= 0; index--) {
    if (!pages.length || !samePage(entry(index), entry(pages.at(-1)))) {
      pages.push(index);
    }
  }
  // One page back is the Back button's, or this is a search itself.
  if (pages.slice(0, 2).some(isResults)) {
    return null;
  }
  const index = pages.slice(2).find(isResults);
  if (index === undefined) {
    return null;
  }
  return {
    iconSrc: "chrome://browser/skin/back.svg",
    l10nId: "smart-actions-back-to-results",
    run: () => {
      browser.gotoIndex(index);
      browser.focus();
    },
    telemetry: { pages_back: pages.indexOf(index) },
    type: "back_to_results",
  };
}

/**
 * @param {MozBrowser} browser
 * @param {(browser: MozBrowser) => void} onChange - Called when something the
 *   actions depend on changes, like what the page declares.
 * @param {Set<string>} disabled - Action types the user turned off.
 * @returns {ToolbarAction[]} The page's local actions.
 */
export function localActions(browser, onChange, disabled) {
  const info = kindInfo(browser, onChange);
  const win = browser.documentGlobal;
  const smartPage = ACTION_TYPES.smart_page.available(win);
  const group = lazy.SmartWindowAvailability.isAvailable("autoTabGrouping");
  const pages = comparesTabs(info)
    ? sameKindPages(win, info.kind, onChange)
    : null;
  const others = pages?.size > 1;
  return [
    backToResultsAction(browser),
    // Not looked up when turned off.
    !disabled.has("resume") && journeyAction(browser, onChange),
    smartPage && smartPageAction(browser, info),
    watchAction(browser, info),
    info.steps &&
      KINDS[info.kind].jump && {
        ...jumpAction(browser.documentGlobal, undefined, info.steps),
        l10nId: KINDS[info.kind].jump,
      },
    // Last, since they're the same on each of the window's pages of the kind.
    smartPage && others && compareAction(browser, info, pages, onChange),
    group && others && groupAction(browser, info, pages, onChange),
  ]
    .filter(action => action && !disabled.has(action.type))
    .map(action => ({ ...action, source: "local" }));
}

/**
 * @param {MozBrowser} browser
 * @param {(browser: MozBrowser) => void} onChange - As for localActions.
 * @returns {boolean} Whether the page's actions depend on the window's other
 *   tabs, as comparing the open pages of its kind does.
 */
export function dependsOnOtherTabs(browser, onChange) {
  return comparesTabs(kindInfo(browser, onChange));
}
