/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { AITabStore } from "moz-src:///browser/components/aiwindow/ui/modules/AITabStore.sys.mjs";
import { isAITabPageEditable } from "moz-src:///browser/components/aiwindow/ui/modules/AITabPageTypes.sys.mjs";
import { getHeadingFont } from "moz-src:///browser/components/aiwindow/ui/modules/AITabHeadingFont.sys.mjs";
import {
  getSmartPageName,
  isSmartPageName,
} from "chrome://browser/content/aiwindow/modules/TrustedInternalURLs.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

/**
 * A stored AI Tab record.
 *
 * @typedef {import("../modules/AITabStore.sys.mjs").AITabRow} AITabRow
 */

/**
 * A page prepared for rendering.
 *
 * @typedef {import("../modules/A2UI.sys.mjs").HydratedAITabData} HydratedAITabData
 */

/**
 * A stored-page lookup and its URL identifiers.
 *
 * @typedef {object} AITabPageLookup
 * @property {AITabRow|null} pageData - Latest stored version, if present.
 * @property {string} pageName - Slug from the page URL.
 * @property {string} url - Full page URL.
 */

/**
 * Page data sent to the viewer, including hydrated content, a localized date,
 * and whether its page type allows the page to be revised.
 *
 * @typedef {AITabRow & HydratedAITabData & {
 *   createdAtLabel: string,
 *   editable: boolean
 * }} AITabData
 */

/**
 * Page lookup response sent to the child actor.
 *
 * @typedef {{success: true, page: AITabData|null} |
 *   {success: false, error: string}} AITabPageLookupResponse
 */

const DELETE_DIALOG_URL =
  "chrome://browser/content/aiwindow/aitab-delete-dialog.html";

const SMART_PAGE_ICON_URL =
  "chrome://browser/content/aiwindow/assets/smart-page-16.svg";

const lazy = XPCOMUtils.declareLazy({
  A2UI: "moz-src:///browser/components/aiwindow/ui/modules/A2UI.sys.mjs",
  applyUserChecks:
    "moz-src:///browser/components/aiwindow/models/aitab/AITabChecklist.sys.mjs",
  checklistItemIds:
    "moz-src:///browser/components/aiwindow/models/aitab/AITabChecklist.sys.mjs",
  AIWINDOW_URL:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindow.sys.mjs",
  AITab: "moz-src:///browser/components/aiwindow/models/aitab/AITab.sys.mjs",
  captureThumbnail:
    "moz-src:///browser/components/aiwindow/models/HistoryThumbnails.sys.mjs",
  getImageUrls:
    "moz-src:///browser/components/aiwindow/ui/modules/A2UI.sys.mjs",
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
  URILoadingHelper: "resource:///modules/URILoadingHelper.sys.mjs",
  fluentStrings: () => {
    return new Localization(["preview/aiWindow.ftl"], true);
  },
});

let smartPageIconDataURI = null;

async function getSmartPageIconDataURI() {
  if (!smartPageIconDataURI) {
    const response = await fetch(SMART_PAGE_ICON_URL);
    const svg = await response.text();
    smartPageIconDataURI = Services.io.newURI(
      `data:image/svg+xml,${encodeURIComponent(svg)}`
    );
  }
  return smartPageIconDataURI;
}

/**
 * Renders the eyebrow shown above a generated page's title.
 *
 * Formatting happens here rather than in the component because the strings
 * are localized in the parent and handed to content ready to display, the
 * same way the history grid passes its timestamps down.
 *
 * "Today" means the same calendar day in the local timezone, which is what a
 * reader means by it. A rolling 24 hour window would call late yesterday
 * today, and comparing timestamps directly would break either side of
 * midnight. `now` is a parameter so tests can pin the boundary rather than
 * racing the clock.
 *
 * @param {number} createdAt - aitab_pages.created_at, in microseconds.
 * @param {number} [now] - Milliseconds to treat as the current time.
 * @returns {string} Empty for a timestamp that is not a usable date.
 */
export function formatCreatedAt(createdAt, now = Date.now()) {
  // The store writes this column as `Date.now() * 1000`.
  const created = new Date(Math.round(createdAt / 1000));
  if (!createdAt || Number.isNaN(created.valueOf())) {
    return "";
  }

  if (created.toDateString() == new Date(now).toDateString()) {
    return lazy.fluentStrings.formatValueSync("aitab-created-today");
  }

  return lazy.fluentStrings.formatValueSync("aitab-created-on", {
    date: created.getTime(),
  });
}

// Shared by every actor, since several tabs can show the same page.
let lastLocalStateUpdate = Promise.resolve();

/**
 * Runs a read and write of a page's local state after any already queued, so
 * that neither overwrites the other's change.
 *
 * @template T
 * @param {() => Promise<T>} update
 * @returns {Promise<T>}
 */
function queueLocalStateUpdate(update) {
  const result = lastLocalStateUpdate.then(update);
  lastLocalStateUpdate = result.catch(() => {});
  return result;
}

/**
 * Parent actor for about:smartpage. Resolves the page name from the page URL
 * into the stored page config that content renders, and owns the destructive
 * actions the page offers.
 */
export class AITabParent extends JSWindowActorParent {
  #headingFontPromise = null;
  #tab;
  #pageOriginId;
  #pageUuid;
  #latestPageRefresh;
  #initialPageLoad;
  #localStateJSON;

  actorCreated() {
    this.#headingFontPromise = this.#loadHeadingFont();

    const browser = this.browsingContext.top.embedderElement;
    this.#setTab(browser?.documentGlobal.gBrowser?.getTabForBrowser(browser));
  }

  didDestroy() {
    this.#pageUuid = undefined;
    this.#setTab(null);
  }

  #setTab(tab) {
    this.#tab?.removeEventListener("TabSelect", this.#onTabSelect);
    this.#tab?.linkedBrowser?.removeEventListener(
      "SwapDocShells",
      this.#onSwapDocShells
    );
    this.#tab?.documentGlobal.removeEventListener(
      "activate",
      this.#onWindowActivate
    );

    this.#latestPageRefresh = undefined;
    this.#tab = tab;

    this.#tab?.addEventListener("TabSelect", this.#onTabSelect);
    this.#tab?.linkedBrowser.addEventListener(
      "SwapDocShells",
      this.#onSwapDocShells
    );
    this.#tab?.documentGlobal.addEventListener(
      "activate",
      this.#onWindowActivate
    );
  }

  async receiveMessage({ data, name }) {
    switch (name) {
      case "AITab:GetPage":
        this.#initialPageLoad ??= this.#handleGetPage().finally(() => {
          this.#initialPageLoad = undefined;
        });
        return this.#initialPageLoad;
      case "AITab:GetPageInfo":
        return this.#handleGetPageInfo();
      case "AITab:HydratePage":
        return this.#handleHydratePage(data);
      case "AITab:GetHeadingFont":
        return { font: await this.#headingFontPromise };
      case "AITab:DeletePage":
        return this.#handleDeletePage(data);
      case "AITab:SetChecklistItemChecked":
        return this.#handleSetChecklistItemChecked(data);
      case "AITab:OpenLink":
        this.#handleOpenLink(data);
        return null;
      case "AITab:RecordView":
        this.#recordView(data);
        return null;
      default:
        console.warn(`AITabParent received unknown message: ${name}`);
        return null;
    }
  }

  /**
   * The slug and URL of the page this tab is showing. The slug of an ai:
   * AITab document is the host of its principal, the slug of about:smartpage
   * is read from the URL. The URL is kept so deleting the page also removes
   * that exact URL from history.
   *
   * Read this as soon as a message from the page arrives. The tab can close
   * while a store call is pending, and reading browsingContext after that
   * throws.
   *
   * @returns {?{pageName: string, url: string}} Null when the URL carries no
   *   usable page name.
   */
  get #currentPage() {
    const url = this.browsingContext?.currentURI?.spec;
    if (!url) {
      return null;
    }

    let pageName;
    if (this.#isAITabDocument) {
      const { host } = this.manager.documentPrincipal;
      pageName = isSmartPageName(host) ? host : null;
    } else {
      pageName = getSmartPageName(URL.parse(url));
    }
    return pageName ? { pageName, url } : null;
  }

  /**
   * Whether this actor serves an ai: AITab document, which reads its page
   * from its own origin rather than from this actor.
   *
   * @returns {boolean}
   */
  get #isAITabDocument() {
    return !!this.manager?.documentPrincipal?.schemeIs("ai");
  }

  /**
   * Handles the activate event to trigger the tab refresh if the
   * tab is already focused when the window is focused again.
   */
  #onWindowActivate = () => {
    if (this.#tab?.selected) {
      this.#onTabSelect();
    }
  };

  /**
   * Handles SwapDocShells event so the window can handle events from
   * it's new tab host after switching windows.
   *
   * @param {Event} event
   */
  #onSwapDocShells = event => {
    const oldBrowser = this.browsingContext.top.embedderElement;
    if (event.currentTarget !== oldBrowser) {
      return;
    }

    const browser = event.detail;
    this.#setTab(browser.documentGlobal.gBrowser.getTabForBrowser(browser));
  };

  #onTabSelect = () => {
    this.#refreshPage().catch(console.error);
  };

  /**
   * Checks for a stored revision, or checks saved from another tab showing
   * the same page, when the tab is selected or the window gains focus. Sends
   * any updated page to the child actor.
   *
   * @returns {Promise<void>} Resolves after checking for and sending any update.
   */
  async #refreshPage() {
    const refresh = Symbol();
    this.#latestPageRefresh = refresh;
    await this.#initialPageLoad;
    if (!this.#tab || this.#latestPageRefresh !== refresh) {
      return;
    }

    const { pageData } = (await this.#getPageData()) ?? {};
    if (!pageData || this.#latestPageRefresh !== refresh) {
      return;
    }

    if (
      this.#pageUuid === pageData.uuid &&
      this.#localStateJSON === JSON.stringify(pageData.localState)
    ) {
      return;
    }

    this.#setShownPage(pageData);
    if (this.#isAITabDocument) {
      this.sendAsyncMessage("AITab:RefreshPageData", null);
      return;
    }

    // Legacy about:smartpage path, to be removed once pages are always served
    // from their ai: origin.
    const page = this.#getPageForUI(pageData);
    if (!page) {
      return;
    }

    this.sendAsyncMessage("AITab:RefreshPageData", page);
  }

  /**
   * Remembers which version and local state the page is showing, so a tab
   * select only refreshes it when either has changed since.
   *
   * @param {AITabRow} pageData
   */
  #setShownPage(pageData) {
    this.#pageUuid = pageData.uuid;
    this.#localStateJSON = JSON.stringify(pageData.localState);
  }

  /**
   * Gets the page data for a Smart Page from the AITabStore
   *
   * @returns {Promise<AITabPageLookup|null>} Lookup result, or null for an invalid page URL.
   */
  async #getPageData() {
    const currentPage = this.#currentPage;
    if (!currentPage) {
      return null;
    }

    const { pageName, url } = currentPage;
    const pageData = await AITabStore.getBySlug(pageName);
    if (pageData) {
      this.#pageOriginId = pageData.convId;
    }

    return { pageData, pageName, url };
  }

  /**
   * Prepares the page and schedules thumbnail recovery after the initial data.
   *
   * @param {AITabRow} pageData - Stored version to hydrate.
   *
   * @returns {AITabData|null} Renderable page, or null without a surface.
   */
  #getPageForUI(pageData) {
    const surface = pageData?.components?.surface;
    if (!surface) {
      return null;
    }

    const a2ui = new lazy.A2UI(surface);
    const ui = a2ui.toUI();
    lazy.applyUserChecks(ui, pageData.localState);
    const page = {
      ...pageData,
      ...ui,
      createdAtLabel: formatCreatedAt(pageData.createdAt),
      editable: isAITabPageEditable(pageData.pageType),
    };
    const imageUrls = lazy.AITab.getSourceImageUrls(
      lazy.getImageUrls(page),
      pageData.context?.urlsUsed
    );

    if (imageUrls.size) {
      // Let the page response reach the child before the thumbnail update.
      Services.tm.dispatchToMainThread(() => {
        if (this.#pageUuid === page.uuid) {
          this.#sendThumbnails(a2ui, page, imageUrls).catch(console.error);
        }
      });
    }

    const pageWithoutImages = { ...page };
    a2ui.replaceImagesWithThumbnails(pageWithoutImages, new Map());
    return pageWithoutImages;
  }

  /**
   * @param {A2UI} a2ui - Hydrates the saved page's image fields.
   * @param {AITabData} page - The page revision whose images are being resolved.
   * @param {Set<string>} imageUrls - Source preview URLs allowed for this page.
   */
  async #sendThumbnails(a2ui, page, imageUrls) {
    const thumbnails = new Map();
    await Promise.all(
      Array.from(imageUrls, async url => {
        const thumbnail = await lazy.captureThumbnail(url);
        if (thumbnail) {
          thumbnails.set(url, thumbnail);
        }
      })
    );

    if (this.#pageUuid === page.uuid && thumbnails.size) {
      a2ui.replaceImagesWithThumbnails(page, thumbnails);
      this.sendAsyncMessage("AITab:RefreshPageData", page);
    }
  }

  /**
   * @returns {Promise<AITabPageLookupResponse>} Page data or a lookup error.
   */
  async #handleGetPage() {
    try {
      const pageDataResults = await this.#getPageData();
      if (!pageDataResults) {
        return { success: false, error: "Invalid page name" };
      }

      const { pageData, url, pageName } = pageDataResults;
      if (!pageData) {
        // Leftover slugs from deleted pages should not keep coming back as a
        // history or address bar result.
        this.#removeFromHistory(pageName, url).catch(error => {
          console.error(
            "Could not remove a missing AI Tab page from history",
            error
          );
        });

        return { success: true, page: null };
      }

      // Pages are served from their ai: origin once that is enabled, and
      // older links to about:smartpage lead there.
      const viewerURL = lazy.AITab.buildViewerURL(pageData.slug);
      if (!viewerURL.startsWith("about:")) {
        this.browsingContext.loadURI(Services.io.newURI(viewerURL), {
          triggeringPrincipal:
            Services.scriptSecurityManager.getSystemPrincipal(),
          loadFlags: Ci.nsIWebNavigation.LOAD_FLAGS_REPLACE_HISTORY,
        });
        return { success: true, page: null };
      }

      const page = this.#getPageForUI(pageData);
      if (!page) {
        return { success: true, page: null };
      }

      this.#storeFavicon(url).catch(console.error);
      this.#setShownPage(pageData);
      return { success: true, page };
    } catch (error) {
      console.error("Failed to retrieve AI Tab page:", error);
      return { success: false, error: "Failed to retrieve page" };
    }
  }

  /**
   * Presentation details of a AITab document, whose content the document
   * reads from its own origin.
   *
   * @returns {Promise<{createdAtLabel: string, editable: boolean}>}
   */
  async #handleGetPageInfo() {
    const pageDataResults = await this.#getPageData();
    const pageData = pageDataResults?.pageData;
    if (!pageData) {
      return { createdAtLabel: "", editable: false };
    }

    this.#storeFavicon(pageDataResults.url).catch(console.error);
    this.#setShownPage(pageData);
    return {
      createdAtLabel: formatCreatedAt(pageData.createdAt),
      editable: isAITabPageEditable(pageData.pageType),
    };
  }

  /**
   * Prepares the surface an ai: AITab document read from its own origin
   * for rendering. The surface comes from a web content process, so a
   * surface A2UI cannot hydrate is rejected with a generic error.
   *
   * @param {{surface: import("../../models/aitab/AITab.sys.mjs").A2UISurface}} data
   * @returns {{page: HydratedAITabData}}
   */
  #handleHydratePage(data) {
    try {
      return { page: new lazy.A2UI(data?.surface).toUI() };
    } catch (error) {
      console.error("Could not hydrate the AITab surface:", error);
      throw new Error("Invalid AITab surface");
    }
  }

  /**
   * Started when the actor is created so the download overlaps the page
   * lookup. createAITab() usually started it during generation, in which case
   * this reuses that download. Content asks for it separately and does not
   * wait for it to render.
   *
   * @returns {Promise<?ArrayBuffer>} Null when the font is unavailable.
   */
  async #loadHeadingFont() {
    try {
      return await getHeadingFont();
    } catch (error) {
      console.error("Failed to download the AI Tab heading font:", error);
      return null;
    }
  }

  /**
   * Asks the user to confirm deleting the page.
   *
   * @param {object} options
   * @param {boolean} options.focusVisible - Whether the button the dialog
   *   focuses shows a focus ring.
   * @returns {Promise<boolean>} Whether the user chose to delete. False when
   *   the tab is closing or a confirmation is already showing.
   */
  async #confirmDelete({ focusVisible }) {
    const browser = this.browsingContext.top.embedderElement;
    if (!browser) {
      return false;
    }
    const dialogArguments = { confirmed: false, focusVisible };
    const { closedPromise, dialog } = browser.documentGlobal.gBrowser
      .getTabDialogBox(browser)
      .open(
        DELETE_DIALOG_URL,
        {
          features: "resizable=no",
          allowDuplicateDialogs: false,
          modalType: Ci.nsIPrompt.MODAL_TYPE_CONTENT,
        },
        dialogArguments
      );
    if (!dialog) {
      return false;
    }
    await closedPromise;
    return dialogArguments.confirmed;
  }

  /**
   * Asks the user to confirm, then deletes the generated page this tab shows,
   * along with the conversation that produced it and its history entries. See
   * AITab.deletePage.
   *
   * @param {?object} data - Message payload from the page.
   * @param {boolean} [data.byKeyboard] - Whether the user asked from the
   *   keyboard.
   * @returns {Promise<object>} `cancelled` is set when the user kept the page.
   */
  async #handleDeletePage(data) {
    const currentPage = this.#currentPage;
    if (!currentPage) {
      return { success: false, error: "Invalid page name" };
    }
    const { pageName, url } = currentPage;
    const focusVisible = data?.byKeyboard === true;

    try {
      if (!(await this.#confirmDelete({ focusVisible }))) {
        return { success: true, cancelled: true };
      }

      // Deleting something already gone is not an error, but the tab still
      // gets sent home: a second tab open on the same page would otherwise be
      // stranded on the unavailable state with nowhere to go.
      if (await lazy.AITab.deletePage(pageName, { historyUrls: [url] })) {
        this.#latestPageRefresh = undefined;
        this.#pageUuid = undefined;
        Glean.smartWindow.aitabDelete.record({ origin_id: this.#pageOriginId });
      }

      // Deferred so the reply reaches content before the tab navigates away.
      Services.tm.dispatchToMainThread(() => this.#returnToSmartWindowHome());

      return { success: true };
    } catch (error) {
      console.error("Could not delete an AI Tab page", error);
      return { success: false, error: "Could not delete the page" };
    }
  }

  /**
   * Saves the user checking or unchecking a checklist item of the page this
   * tab is showing. The page is read from the tab's URL, and the item has to
   * be a checklist item of its latest version.
   *
   * @param {object} data
   * @param {string} data.itemId
   * @param {boolean} data.checked
   * @returns {Promise<{success: boolean, error?: string}>}
   */
  async #handleSetChecklistItemChecked(data) {
    const currentPage = this.#currentPage;
    const itemId = data?.itemId;
    const checked = data?.checked;
    if (
      !currentPage ||
      typeof itemId != "string" ||
      typeof checked != "boolean"
    ) {
      return { success: false, error: "Invalid checklist item" };
    }

    try {
      return await queueLocalStateUpdate(async () => {
        const page = await AITabStore.getBySlug(currentPage.pageName);
        if (!lazy.checklistItemIds(page?.components?.surface).has(itemId)) {
          return { success: false, error: "Invalid checklist item" };
        }

        const localState = {
          ...page.localState,
          checklistItems: {
            ...page.localState?.checklistItems,
            [itemId]: { checked },
          },
        };
        if (!(await AITabStore.updateLocalState(page.slug, localState))) {
          return { success: false, error: "Could not save the checklist item" };
        }
        if (this.#pageUuid === page.uuid) {
          this.#localStateJSON = JSON.stringify(localState);
        }
        return { success: true };
      });
    } catch (error) {
      console.error("Could not save an AI Tab checklist item", error);
      return { success: false, error: "Could not save the checklist item" };
    }
  }

  /**
   * Removes the history entry for a generated page, plus the tab's own URL
   * when it names the same page under a different spelling.
   *
   * @param {string} slug
   * @param {string} tabURL - The tab URL the slug was read from.
   */
  async #removeFromHistory(slug, tabURL) {
    const urls = new Set([
      `about:smartpage?page=${slug}`,
      `ai://${slug}/`,
      tabURL,
    ]);
    await lazy.PlacesUtils.history.remove([...urls]);
  }

  /**
   * Stores the smart page icon in Places for the page URL, so page-icon:
   * lookups (mention chips, chat links, urlbar) resolve it. The tab icon is a
   * chrome: URL, which FaviconLoader never stores. Skipped wherever the visit
   * itself would not be kept.
   *
   * @param {string} url - The tab URL, already validated by #currentPage.
   */
  async #storeFavicon(url) {
    if (!Services.prefs.getBoolPref("places.history.enabled", true)) {
      return;
    }
    await lazy.PlacesUtils.favicons.setFaviconForPage(
      Services.io.newURI(url),
      Services.io.newURI(SMART_PAGE_ICON_URL),
      await getSmartPageIconDataURI()
    );
  }

  /**
   * Opens a link from anywhere on a generated page. Kept separate from
   * AIChatContentParent's handler so AI Tab clicks stay out of chat's
   * recordUriLoad() metric. The click is recorded after the attempt, with
   * a result of "switch", "new", or "error".
   *
   * @param {object} data
   * @param {string} data.url
   * @param {boolean} [data.preferSwitchToTab]
   * @param {string} [data.component_type] - Catalog component the link was
   *   in, the same name creation telemetry records, or "unknown".
   */
  #handleOpenLink({ url, preferSwitchToTab, component_type } = {}) {
    // Links come from model output, so only http and https are opened.
    // file:, data: and javascript: URLs are dropped, as is a missing or
    // unparseable url: URL.parse returns null for those.
    const uri = URL.parse(url);
    if (uri?.protocol != "http:" && uri?.protocol != "https:") {
      return;
    }

    const window = this.browsingContext?.topChromeWindow;
    if (!window) {
      return;
    }

    // The click is the user's choice to open the link, so it is recorded
    // whether the tab switch or the new load succeeds.
    let result = "new";
    try {
      if (
        preferSwitchToTab &&
        lazy.URILoadingHelper.switchToTabHavingURI(window, url, false, {})
      ) {
        result = "switch";
      } else {
        const { userContextId } =
          window.gBrowser.selectedBrowser.browsingContext.originAttributes;
        lazy.URILoadingHelper.openWebLinkIn(window, url, "tab", {
          triggeringPrincipal:
            Services.scriptSecurityManager.createNullPrincipal({
              userContextId,
            }),
          userContextId,
          forceForeground: false,
        });
      }
    } catch (error) {
      console.error("Could not open an AI Tab link", error);
      result = "error";
    }

    Glean.smartWindow.aitabLinkClick.record({
      component_type,
      origin_id: this.#pageOriginId,
      result,
    });
  }

  /**
   * Records the status the page settled on, and whether the heading font
   * installed. Content is untrusted, so anything other than the three
   * statuses the page sets is recorded as an error.
   *
   * @param {object} data
   * @param {string} [data.outcome]
   * @param {string} [data.font]
   */
  #recordView(data) {
    const known = ["ready", "unavailable", "error"];
    const outcome = known.includes(data?.outcome) ? data.outcome : "error";
    const font = known.includes(data?.font) ? data.font : "error";
    Glean.smartWindow.aitabView.record({
      font,
      origin_id: this.#pageOriginId,
      outcome,
    });
  }

  /**
   * Sends the tab back to the Smart Window home page once its content has been
   * deleted, so the user is not left on a page that no longer exists.
   *
   * This has to run in the parent: the home page is a chrome: URL and
   * about:smartpage is content, which is not allowed to navigate itself there.
   */
  #returnToSmartWindowHome() {
    // about:smartpage is not MAKE_LINKABLE, so web content cannot load it at
    // all, framed or otherwise: this is always the tab's own top-level context.
    // The optional call covers the tab being closed mid-delete.
    this.browsingContext?.loadURI(Services.io.newURI(lazy.AIWINDOW_URL), {
      triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
    });
  }
}
