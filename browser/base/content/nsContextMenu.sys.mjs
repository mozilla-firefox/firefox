/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  AIWindow:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindow.sys.mjs",
  AIWindowMenu:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindowMenu.sys.mjs",
  BrowserSearchTelemetry:
    "moz-src:///browser/components/search/BrowserSearchTelemetry.sys.mjs",
  BrowserUtils: "resource://gre/modules/BrowserUtils.sys.mjs",
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  ContextualIdentityService:
    "moz-src:///toolkit/components/contextualidentity/ContextualIdentityService.sys.mjs",
  DevToolsShim: "chrome://devtools-startup/content/DevToolsShim.sys.mjs",
  E10SUtils: "resource://gre/modules/E10SUtils.sys.mjs",
  GenAI: "moz-src:///browser/components/genai/GenAI.sys.mjs",
  LinkPreview: "moz-src:///browser/components/genai/LinkPreview.sys.mjs",
  LoginHelper: "resource://gre/modules/LoginHelper.sys.mjs",
  LoginManagerContextMenu:
    "resource://gre/modules/LoginManagerContextMenu.sys.mjs",
  MiniWindowManager:
    "moz-src:///browser/components/miniwindow/MiniWindowManager.sys.mjs",
  NetUtil: "resource://gre/modules/NetUtil.sys.mjs",
  NimbusFeatures: "resource://nimbus/ExperimentAPI.sys.mjs",
  PrivateBrowsingUtils: "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
  ScreenshotsUtils:
    "moz-src:///browser/components/screenshots/ScreenshotsUtils.sys.mjs",
  SELECTION_MODES:
    "moz-src:///browser/components/screenshots/ScreenshotsSelectionModes.sys.mjs",
  SearchService: "moz-src:///toolkit/components/search/SearchService.sys.mjs",
  SearchUIUtils: "moz-src:///browser/components/search/SearchUIUtils.sys.mjs",
  SearchUtils: "moz-src:///toolkit/components/search/SearchUtils.sys.mjs",
  SelectionUtils: "resource://gre/modules/SelectionUtils.sys.mjs",
  ShortcutUtils: "resource://gre/modules/ShortcutUtils.sys.mjs",
  TranslationsParent: "resource://gre/actors/TranslationsParent.sys.mjs",
  TranslationsUtils:
    "chrome://global/content/translations/TranslationsUtils.mjs",
  WebsiteFilter: "resource:///modules/policies/WebsiteFilter.sys.mjs",
});

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";
import { AppConstants } from "resource://gre/modules/AppConstants.sys.mjs";
import { PdfJsContextMenu } from "resource://pdf.js/PdfJsContextMenu.sys.mjs";

ChromeUtils.defineLazyGetter(lazy, "ReferrerInfo", () =>
  Components.Constructor(
    "@mozilla.org/referrer-info;1",
    "nsIReferrerInfo",
    "init"
  )
);

// Badge variants for menu items. #setFeatureBadge maps each to its label's
// l10n id; NEW additionally uses the filled `badge-new` style, BETA the
// default outlined one.
const BADGE_TYPE = {
  NEW: "new",
  BETA: "beta",
};

// Formatted badge labels, keyed by l10n id.
const badgeL10nCache = new Map();

XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "TEXT_RECOGNITION_ENABLED",
  "dom.text-recognition.enabled",
  false
);

XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "STRIP_ON_SHARE_ENABLED",
  "privacy.query_stripping.strip_on_share.enabled",
  false
);

XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "gPrintEnabled",
  "print.enabled",
  false
);

XPCOMUtils.defineLazyServiceGetter(
  lazy,
  "QueryStringStripper",
  "@mozilla.org/url-query-string-stripper;1",
  Ci.nsIURLQueryStringStripper
);

XPCOMUtils.defineLazyServiceGetter(
  lazy,
  "clipboard",
  "@mozilla.org/widget/clipboardhelper;1",
  Ci.nsIClipboardHelper
);

XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "VIEW_PASSWORDS_DISABLED",
  "pref.privacy.disable_button.view_passwords",
  false
);

const PASSWORD_FIELDNAME_HINTS = ["current-password", "new-password"];
const USERNAME_FIELDNAME_HINT = "username";

function isContentAccessibleResource(spec) {
  if (!spec.startsWith("resource:")) {
    return false;
  }
  const url = URL.parse(spec);
  return url?.protocol == "resource:" && url.host == "content-accessible";
}

const IMAGE_ONLY_PROTOCOLS = [
  "cached-favicon:",
  "moz-icon:",
  "moz-newtab-wallpaper:",
  "moz-page-thumb:",
  "moz-remote-image:",
  "page-icon:",
];

export class nsContextMenu {
  /**
   * A promise to retrieve the translations language pair
   * if the context menu was opened in a context relevant to
   * open the SelectTranslationsPanel.
   *
   * @type {Promise<{sourceLanguage: string, targetLanguage: string}>}
   */
  #translationsLangPairPromise;

  /**
   * The promise of the language pair to translate the page with when the
   * translate-page menuitem is activated, resolving to null if no target
   * language could be resolved.
   *
   * @type {Promise<{sourceLanguage: string, targetLanguage: string} | null>}
   */
  #translatePageLangPairPromise;

  /**
   * Aborted when this menu is hidden. Menu items can check its signal to
   * discard asynchronous work that finishes after the menu that started it
   * has closed, since the items are reused by whichever menu opens next.
   *
   * @type {AbortController}
   */
  #menuHiddenController = new AbortController();

  /**
   * Cancels the login lookup for this menu once the menu is gone, so that a
   * result arriving late is discarded instead of being applied to a menu it was
   * not looked up for.
   *
   * @type {?AbortController}
   */
  #passwordItemsAbortController = null;

  /**
   * Settles once the asynchronous part of the password manager items has been
   * applied or discarded.
   *
   * @type {Promise<void>}
   */
  #passwordItemsReady = Promise.resolve();

  constructor(aXulMenu, aIsShift) {
    this.window = aXulMenu.documentGlobal;
    this.document = aXulMenu.ownerDocument;

    // Get contextual info.
    this.setContext();

    if (!this.shouldDisplay) {
      return;
    }

    const { gBrowser } = this.window;

    this.isContentSelected = !this.selectionInfo.docSelectionIsCollapsed;
    if (!aIsShift) {
      let tab =
        gBrowser && gBrowser.getTabForBrowser
          ? gBrowser.getTabForBrowser(this.browser)
          : undefined;

      let subject = {
        menu: aXulMenu,
        tab,
        timeStamp: this.timeStamp,
        isContentSelected: this.isContentSelected,
        inFrame: this.inFrame,
        isTextSelected: this.isTextSelected,
        onTextInput: this.onTextInput,
        onLink: this.onLink,
        onImage: this.onImage,
        onVideo: this.onVideo,
        onAudio: this.onAudio,
        onCanvas: this.onCanvas,
        onEditable: this.onEditable,
        onSpellcheckable: this.onSpellcheckable,
        onPassword: this.onPassword,
        passwordRevealed: this.passwordRevealed,
        srcUrl: this.originalMediaURL,
        frameUrl: this.contentData ? this.contentData.docLocation : undefined,
        pageUrl: this.browser ? this.browser.currentURI.spec : undefined,
        linkText: this.linkTextStr,
        linkUrl: this.linkURL,
        linkURI: this.linkURI,
        selectionText: this.isTextSelected
          ? this.selectionInfo.fullText
          : undefined,
        frameId: this.frameID,
        webExtBrowserType: this.webExtBrowserType,
        webExtContextData: this.contentData
          ? this.contentData.webExtContextData
          : undefined,
      };
      subject.wrappedJSObject = subject;
      Services.obs.notifyObservers(subject, "on-build-contextmenu");
    }

    this.viewFrameSourceElement = this.document.getElementById(
      "context-viewframesource"
    );

    // Reset after "on-build-contextmenu" notification in case selection was
    // changed during the notification.
    this.isContentSelected = !this.selectionInfo.docSelectionIsCollapsed;
    this.onPlainTextLink = false;

    // Initialize (disable/remove) menu items.
    this.initItems(aXulMenu);
  }

  setContext() {
    let context = Object.create(null);

    if (nsContextMenu.contentData) {
      this.contentData = nsContextMenu.contentData;
      context = this.contentData.context;
      nsContextMenu.contentData = null;
    }

    const { gBrowser } = this.window;

    this.shouldDisplay = context.shouldDisplay;
    this.timeStamp = context.timeStamp;

    // Assign what's _possibly_ needed from `context` sent by ContextMenuChild.sys.mjs
    // Keep this consistent with the similar code in ContextMenu's _setContext
    this.imageDescURL = context.imageDescURL;
    this.imageInfo = context.imageInfo;
    this.mediaURL = context.mediaURL || context.bgImageURL;
    this.originalMediaURL = context.originalMediaURL || this.mediaURL;
    this.webExtBrowserType = context.webExtBrowserType;

    this.canSpellCheck = context.canSpellCheck;
    this.hasBGImage = context.hasBGImage;
    this.hasMultipleBGImages = context.hasMultipleBGImages;
    this.isDesignMode = context.isDesignMode;
    this.inFrame = context.inFrame;
    this.inPDFViewer = context.inPDFViewer;
    this.inSrcdocFrame = context.inSrcdocFrame;
    this.inSyntheticDoc = context.inSyntheticDoc;
    this.inTabBrowser = context.inTabBrowser;
    this.inWebExtBrowser = context.inWebExtBrowser;

    this.link = context.link;
    this.linkDownload = context.linkDownload;
    this.linkProtocol = context.linkProtocol;
    this.linkTextStr = context.linkTextStr;
    this.linkURL = context.linkURL;
    this.linkURI = this.getLinkURI(); // can't send; regenerate

    this.userSelectionIncludesLink = context.userSelectionIncludesLink;

    this.onAudio = context.onAudio;
    this.onCanvas = context.onCanvas;
    this.onCompletedImage = context.onCompletedImage;
    this.onDRMMedia = context.onDRMMedia;
    this.onPiPVideo = context.onPiPVideo;
    this.onEditable = context.onEditable;
    this.onImage = context.onImage;
    this.onSearchField = context.onSearchField;
    this.onLink = context.onLink;
    this.onLoadedImage = context.onLoadedImage;
    this.onMailtoLink = context.onMailtoLink;
    this.onTelLink = context.onTelLink;
    this.onMozExtLink = context.onMozExtLink;
    this.onNumeric = context.onNumeric;
    this.onPassword = context.onPassword;
    this.passwordRevealed = context.passwordRevealed;
    this.onSaveableLink = context.onSaveableLink;
    this.onSpellcheckable = context.onSpellcheckable;
    this.onTextInput = context.onTextInput;
    this.onVideo = context.onVideo;

    this.target = context.target;
    this.targetIdentifier = context.targetIdentifier;

    this.principal = context.principal;
    this.storagePrincipal = context.storagePrincipal;
    this.frameID = context.frameID;
    this.frameOuterWindowID = context.frameOuterWindowID;
    this.frameBrowsingContext = BrowsingContext.get(
      context.frameBrowsingContextID
    );

    this.inSyntheticDoc = context.inSyntheticDoc;
    this.inAboutDevtoolsToolbox = context.inAboutDevtoolsToolbox;

    this.isSponsoredLink = context.isSponsoredLink;

    // Everything after this isn't sent directly from ContextMenu
    if (this.target) {
      this.ownerDoc = this.target.ownerDocument;
    }

    this.policyContainer = lazy.E10SUtils.deserializePolicyContainer(
      context.policyContainer
    );

    if (this.contentData) {
      this.browser = this.contentData.browser;
      this.selectionInfo = this.contentData.selectionInfo;
      this.actor = this.contentData.actor;
    } else {
      const { SelectionUtils } = ChromeUtils.importESModule(
        "resource://gre/modules/SelectionUtils.sys.mjs"
      );

      this.browser = this.ownerDoc.defaultView.docShell.chromeEventHandler;
      this.selectionInfo = SelectionUtils.getSelectionDetails(
        this.browser.documentGlobal
      );
      this.actor =
        this.browser.browsingContext.currentWindowGlobal.getActor(
          "ContextMenu"
        );
    }

    this.remoteType = this.actor.manager.domProcess.remoteType;

    this.screenXDevPx = context.screenXDevPx;
    this.screenYDevPx = context.screenYDevPx;

    this.selectedText = this.selectionInfo.text;
    this.isTextSelected = !!this.selectedText.length;
    this.webExtBrowserType = this.browser.getAttribute(
      "webextension-view-type"
    );
    this.inWebExtBrowser = !!this.webExtBrowserType;
    this.inTabBrowser =
      gBrowser && gBrowser.getTabForBrowser
        ? !!gBrowser.getTabForBrowser(this.browser)
        : false;

    let { InlineSpellCheckerUI } = this.window;
    if (context.shouldInitInlineSpellCheckerUINoChildren) {
      InlineSpellCheckerUI.initFromRemote(
        this.contentData.spellInfo,
        this.actor.manager
      );
    }

    if (this.contentData.spellInfo) {
      this.spellSuggestions = this.contentData.spellInfo.spellSuggestions;
    }

    if (context.shouldInitInlineSpellCheckerUIWithChildren) {
      InlineSpellCheckerUI.initFromRemote(
        this.contentData.spellInfo,
        this.actor.manager
      );
      let canSpell = InlineSpellCheckerUI.canSpellCheck && this.canSpellCheck;
      this.showItem("spell-check-enabled", canSpell);
    }

    this.hasTextFragments = context.hasTextFragments;
    this.textFragmentURL = null;

    this.pdfjsContextMenu = new PdfJsContextMenu(this, context);
  } // setContext

  hiding(aXulMenu) {
    if (this.actor) {
      this.actor.hiding();
    }

    aXulMenu.showHideSeparators = null;

    this.contentData = null;
    this.#passwordItemsAbortController?.abort();
    this.#menuHiddenController.abort();
    this.window.InlineSpellCheckerUI.clearSuggestionsFromMenu();
    this.window.InlineSpellCheckerUI.clearDictionaryListFromMenu();
    this.window.InlineSpellCheckerUI.uninit();
    if (
      Cu.isESModuleLoaded(
        "resource://gre/modules/LoginManagerContextMenu.sys.mjs"
      )
    ) {
      lazy.LoginManagerContextMenu.clearLoginsFromMenu(this.document);
    }

    // This handler self-deletes, only run it if it is still there:
    if (this._onPopupHiding) {
      this._onPopupHiding();
    }
  }

  initItems(aXulMenu) {
    this.initOpenItems();
    this.initNavigationItems();
    this.initViewItems();
    this.initImageItems();
    this.initMiscItems();
    this.initSpellingItems();
    this.initSaveItems();
    this.initSyncItems();
    this.initClipboardItems();
    this.initMediaPlayerItems();
    this.initLeaveDOMFullScreenItems();
    this.initPasswordManagerItems();
    this.initViewSourceItems();
    this.initScreenshotItem();
    this.initPasswordControlItems();
    this.initTextFragmentItems();
    this.pdfjsContextMenu.initItems();

    this.showHideSeparators(aXulMenu);
    if (!aXulMenu.showHideSeparators) {
      // Set the showHideSeparators function on the menu itself so that
      // the extension code (ext-menus.js) can call it after modifying
      // the menus.
      aXulMenu.showHideSeparators = () => {
        this.showHideSeparators(aXulMenu);
      };
    }
  }

  initTextFragmentItems() {
    const shouldShow =
      !(
        this.inPDFViewer ||
        this.inFrame ||
        this.onEditable ||
        this.browser.currentURI.schemeIs("view-source")
      ) &&
      (this.hasTextFragments || this.isContentSelected) &&
      !this.onLink;
    this.showItem("context-copy-link-to-highlight", shouldShow);
    this.showItem(
      "context-copy-clean-link-to-highlight",
      shouldShow && lazy.STRIP_ON_SHARE_ENABLED
    );

    // disables both options by default, while API tries to build a text fragment
    this.setItemAttr("context-copy-link-to-highlight", "disabled", true);
    this.setItemAttr("context-copy-clean-link-to-highlight", "disabled", true);

    // Only show remove option if there are text fragments on the page.
    this.showItem("context-sep-highlights", this.hasTextFragments);
    this.showItem("context-remove-highlight", this.hasTextFragments);
  }

  async getTextDirective() {
    this.textFragmentURL = await this.actor.getTextDirective();

    // enable menu items when a text fragment can be built
    if (this.textFragmentURL) {
      this.setItemAttr("context-copy-link-to-highlight", "disabled", null);
      let link = this.getLinkURI(this.textFragmentURL);
      let disabledAttr = this.#canStripParams(link) ? null : true;
      this.setItemAttr(
        "context-copy-clean-link-to-highlight",
        "disabled",
        disabledAttr
      );
    }
  }

  async removeAllTextFragments() {
    await this.actor.removeAllTextFragments();
  }

  copyLinkToHighlight(stripSiteTracking = false) {
    if (this.textFragmentURL) {
      if (stripSiteTracking) {
        const uri = this.getLinkURI(this.textFragmentURL);
        this.copyStrippedLink(uri);
      } else {
        this.copyLink(this.textFragmentURL);
      }
    }
  }

  initOpenItems() {
    var isMailtoInternal = false;
    if (this.onMailtoLink) {
      var mailtoHandler = Cc[
        "@mozilla.org/uriloader/external-protocol-service;1"
      ]
        .getService(Ci.nsIExternalProtocolService)
        .getProtocolHandlerInfo("mailto");
      isMailtoInternal =
        !mailtoHandler.alwaysAskBeforeHandling &&
        mailtoHandler.preferredAction == Ci.nsIHandlerInfo.useHelperApp &&
        mailtoHandler.preferredApplicationHandler instanceof
          Ci.nsIWebHandlerApp;
    }

    if (
      this.isTextSelected &&
      !this.onLink &&
      this.selectionInfo &&
      this.selectionInfo.linkURL
    ) {
      this.linkURL = this.selectionInfo.linkURL;
      this.linkURI = this.getLinkURI();

      this.linkTextStr = this.selectionInfo.linkText;
      this.onPlainTextLink = true;
    }

    let { window, document } = this;
    var inContainer = false;
    if (this.contentData.userContextId) {
      inContainer = true;
      var item = document.getElementById("context-openlinkincontainertab");

      item.setAttribute("data-usercontextid", this.contentData.userContextId);

      var label = lazy.ContextualIdentityService.getUserContextLabel(
        this.contentData.userContextId
      );

      document.l10n.setAttributes(
        item,
        "main-context-menu-open-link-in-container-tab-2",
        {
          containerName: label,
        }
      );
    }

    var shouldShow =
      this.onSaveableLink || isMailtoInternal || this.onPlainTextLink;
    var isWindowPrivate = lazy.PrivateBrowsingUtils.isWindowPrivate(window);
    let showContainers =
      Services.prefs.getBoolPref("privacy.userContext.enabled") &&
      lazy.ContextualIdentityService.getPublicIdentities().length;
    let showSplitViews = Services.prefs.getBoolPref(
      "browser.tabs.splitView.enabled"
    );

    // TODO: Bug 2094287 - Support opening links in a mini window from popups and Document
    // Picture-in-Picture windows.
    let showMiniWindow =
      Services.prefs.getBoolPref("browser.mini-window.enabled", false) &&
      this.window.toolbar.visible &&
      !this.window.browsingContext.isDocumentPiP;
    let currentTabInSplitView = !!window.gBrowser?.selectedTab?.splitview;
    let showSmartWindow = lazy.AIWindow.isAIWindowEnabled();
    this.showItem("context-openlink", shouldShow && !isWindowPrivate);
    let miniWindowItem = this.document.getElementById(
      "context-openlinkminiwindow"
    );
    this.showItem(miniWindowItem, shouldShow && showMiniWindow);
    this.#setFeatureBadge(
      miniWindowItem,
      shouldShow && showMiniWindow,
      BADGE_TYPE.BETA
    );
    this.showItem(
      "context-openlinkprivate",
      shouldShow && lazy.PrivateBrowsingUtils.enabled
    );
    this.showItem(
      "context-openlinksmartwindow",
      shouldShow && showSmartWindow && !isWindowPrivate
    );
    this.showItem("context-openlinkintab", shouldShow && !inContainer);
    this.showItem("context-openlinkincontainertab", shouldShow && inContainer);
    this.showItem(
      "context-openlinkinusercontext-menu",
      shouldShow && !isWindowPrivate && showContainers
    );
    this.showItem("context-openlinkincurrent", this.onPlainTextLink);
    this.showItem(
      "context-previewlink",
      lazy.LinkPreview.shouldShowContextMenu(this)
    );
    let isHiddenTab = !!window.gBrowser?.getTabForBrowser(this.browser)?.hidden;
    let isPinnedTab = !!window.gBrowser?.getTabForBrowser(this.browser)?.pinned;
    this.showItem(
      "context-openlinkinsplitview",
      shouldShow &&
        showSplitViews &&
        !currentTabInSplitView &&
        !isHiddenTab &&
        !isPinnedTab
    );
  }

  initNavigationItems() {
    var shouldShow =
      !(
        this.isContentSelected ||
        this.onLink ||
        this.onImage ||
        this.onCanvas ||
        this.onVideo ||
        this.onAudio ||
        this.onTextInput ||
        this.window.browsingContext.isDocumentPiP
      ) && this.inTabBrowser;
    if (AppConstants.platform == "macosx") {
      for (let id of [
        "context-back",
        "context-forward",
        "context-reload",
        "context-stop",
        "context-sep-navigation",
      ]) {
        this.showItem(id, shouldShow);
      }
    } else {
      this.showItem("context-navigation", shouldShow);
    }

    let stopped =
      this.window.XULBrowserWindow.stopCommand.getAttribute("disabled") ==
      "true";

    let stopReloadItem = "";
    if (shouldShow) {
      stopReloadItem = stopped ? "reload" : "stop";
    }

    this.showItem("context-reload", stopReloadItem == "reload");
    this.showItem("context-stop", stopReloadItem == "stop");

    let { document } = this;
    let initBackForwardMenuItemTooltip = (
      menuItemId,
      l10nId,
      shortcutId,
      l10nIdWithoutShortcut
    ) => {
      // On macOS regular menuitems are used and the shortcut isn't added
      if (AppConstants.platform == "macosx") {
        return;
      }

      // The sidebar has no navigation shortcuts.
      let key = document.getElementById(shortcutId);
      let menuItem = document.getElementById(menuItemId);
      if (key && lazy.ShortcutUtils.hasShortcut(key)) {
        document.l10n.setAttributes(menuItem, l10nId, {
          shortcut: lazy.ShortcutUtils.prettifyShortcut(key),
        });
      } else {
        document.l10n.setAttributes(menuItem, l10nIdWithoutShortcut);
      }
    };

    initBackForwardMenuItemTooltip(
      "context-back",
      "main-context-menu-back-3",
      "goBackKb",
      "main-context-menu-back-without-shortcut"
    );

    initBackForwardMenuItemTooltip(
      "context-forward",
      "main-context-menu-forward-3",
      "goForwardKb",
      "main-context-menu-forward-without-shortcut"
    );
  }

  initLeaveDOMFullScreenItems() {
    // only show the option if the user is in DOM fullscreen
    var shouldShow = this.target.ownerDocument.fullscreen;
    this.showItem("context-leave-dom-fullscreen", shouldShow);
  }

  initSaveItems() {
    var shouldShow = !(
      this.onTextInput ||
      this.onLink ||
      this.isContentSelected ||
      this.onImage ||
      this.onCanvas ||
      this.onVideo ||
      this.onAudio
    );
    this.showItem("context-savepage", shouldShow);

    // Save link depends on whether we're in a link, or selected text matches valid URL pattern.
    this.showItem(
      "context-savelink",
      this.onSaveableLink || this.onPlainTextLink
    );
    if (
      (this.onSaveableLink || this.onPlainTextLink) &&
      Services.policies.status === Services.policies.ACTIVE
    ) {
      this.setItemAttr(
        "context-savelink",
        "disabled",
        !lazy.WebsiteFilter.isAllowed(this.linkURL)
      );
    }

    // Save video and audio don't rely on whether it has loaded or not.
    this.showItem("context-savevideo", this.onVideo);
    this.showItem("context-saveaudio", this.onAudio);
    this.showItem("context-video-saveimage", this.onVideo);
    this.setItemAttr("context-savevideo", "disabled", !this.mediaURL);
    this.setItemAttr("context-saveaudio", "disabled", !this.mediaURL);
    this.showItem("context-sendvideo", this.onVideo);
    this.showItem("context-sendaudio", this.onAudio);
    let mediaIsBlob = this.mediaURL.startsWith("blob:");
    this.setItemAttr(
      "context-sendvideo",
      "disabled",
      !this.mediaURL || mediaIsBlob
    );
    this.setItemAttr(
      "context-sendaudio",
      "disabled",
      !this.mediaURL || mediaIsBlob
    );

    if (
      Services.policies.status === Services.policies.ACTIVE &&
      !Services.policies.isAllowed("filepickers")
    ) {
      // When file pickers are disallowed by enterprise policy,
      // these items silently fail. So to avoid confusion, we
      // disable them.
      for (let item of [
        "context-savepage",
        "context-savelink",
        "context-savevideo",
        "context-saveaudio",
        "context-video-saveimage",
        "context-saveaudio",
      ]) {
        this.setItemAttr(item, "disabled", true);
      }
    }
  }

  initImageItems() {
    // Reload image depends on an image that's not fully loaded
    this.showItem(
      "context-reloadimage",
      this.onImage && !this.onCompletedImage
    );

    // Some protocols only return images in an image context and can no longer
    // be loaded otherwise.
    const mediaURL = URL.parse(this.mediaURL);
    const isImageOnlyProtocol =
      mediaURL && IMAGE_ONLY_PROTOCOLS.includes(mediaURL.protocol);

    // View image depends on having an image that's not standalone
    // (or is in a frame), or a canvas. If this isn't an image, check
    // if there is a background image.
    let showViewImage =
      ((this.onImage && (!this.inSyntheticDoc || this.inFrame)) ||
        this.onCanvas) &&
      !this.inPDFViewer;
    let showBGImage =
      this.hasBGImage &&
      !this.hasMultipleBGImages &&
      !this.inSyntheticDoc &&
      !this.inPDFViewer &&
      !this.isContentSelected &&
      !this.onImage &&
      !this.onCanvas &&
      !this.onVideo &&
      !this.onAudio &&
      !this.onLink &&
      !this.onTextInput;
    this.showItem(
      "context-viewimage",
      (showViewImage || showBGImage) && !isImageOnlyProtocol
    );

    // Save image depends on having loaded its content.
    this.showItem(
      "context-saveimage",
      (this.onLoadedImage && !isImageOnlyProtocol) || this.onCanvas
    );

    if (Services.policies.status === Services.policies.ACTIVE) {
      // When file pickers are disallowed by enterprise policy,
      // this item silently fails. So to avoid confusion, we
      // disable it.
      this.setItemAttr(
        "context-saveimage",
        "disabled",
        !Services.policies.isAllowed("filepickers")
      );
    }

    // Note: the element doesn't exist on all platforms, but showItem() takes
    // care of that by itself.
    this.showItem("context-copyimage-contents", this.onImage || this.onCanvas);

    // Copy image location depends on whether we're on an image.
    this.showItem("context-copyimage", this.onImage || showBGImage);

    // Performing text recognition only works on images, and if the feature is enabled.
    this.showItem(
      "context-imagetext",
      this.onImage &&
        Services.appinfo.isTextRecognitionSupported &&
        lazy.TEXT_RECOGNITION_ENABLED
    );

    // Send media URL (but not for canvas, since it's a big data: URL)
    this.showItem("context-sendimage", this.onImage || showBGImage);

    // View Image Info defaults to false, user can enable
    var showViewImageInfo =
      this.onImage &&
      Services.prefs.getBoolPref("browser.menu.showViewImageInfo", false);

    this.showItem("context-viewimageinfo", showViewImageInfo);
    // The image info popup is broken for WebExtension popups, since the browser
    // is destroyed when the popup is closed.
    this.setItemAttr(
      "context-viewimageinfo",
      "disabled",
      this.webExtBrowserType === "popup"
    );
    // Open the link to more details about the image. Does not apply to
    // background images.
    this.showItem(
      "context-viewimagedesc",
      this.onImage && this.imageDescURL !== ""
    );

    this.showAndFormatVisualSearchContextItem();

    // Set as Desktop background depends on whether an image or canvas was
    // clicked on, and only works if we have a shell service.
    var haveSetDesktopBackground = false;

    if (
      AppConstants.HAVE_SHELL_SERVICE &&
      Services.policies.isAllowed("setDesktopBackground")
    ) {
      // Only enable Set as Desktop Background if we can get the shell service.
      var shell = this.window.getShellService();
      if (shell) {
        haveSetDesktopBackground = shell.canSetDesktopBackground;
      }
    }

    let canSetDesktopBackground =
      haveSetDesktopBackground && (this.onLoadedImage || this.onCanvas);

    this.showItem("context-setDesktopBackground", canSetDesktopBackground);

    if (canSetDesktopBackground) {
      this.document.getElementById("context-setDesktopBackground").disabled =
        this.contentData.disableSetDesktopBackground;
    }
  }

  initViewItems() {
    var inMiniWindow =
      this.document.documentElement.hasAttribute("mini-window");

    this.showItem(
      "context-viewpartialsource-selection",
      !this.inAboutDevtoolsToolbox &&
        !inMiniWindow &&
        this.isContentSelected &&
        this.selectionInfo.isDocumentLevelSelection
    );

    this.showItem(
      "context-print-selection",
      !this.inAboutDevtoolsToolbox &&
        this.isContentSelected &&
        this.selectionInfo.isDocumentLevelSelection &&
        lazy.gPrintEnabled &&
        !this.onLink
    );

    var showViewSource = !(
      this.isContentSelected ||
      this.onImage ||
      this.onCanvas ||
      this.onVideo ||
      this.onAudio ||
      this.onLink ||
      this.onTextInput ||
      this.window.browsingContext.isDocumentPiP ||
      inMiniWindow
    );

    var showInspect =
      this.inTabBrowser &&
      !this.inAboutDevtoolsToolbox &&
      !inMiniWindow &&
      Services.prefs.getBoolPref("devtools.inspector.enabled", true) &&
      !Services.prefs.getBoolPref("devtools.policy.disabled", false) &&
      !(
        this.browser.contentPrincipal?.isSystemPrincipal &&
        Services.prefs.prefIsLocked("devtools.chrome.enabled") &&
        !Services.prefs.getBoolPref("devtools.chrome.enabled", false)
      );

    var showInspectA11Y =
      showInspect &&
      Services.prefs.getBoolPref("devtools.accessibility.enabled", false) &&
      Services.prefs.getBoolPref("devtools.enabled", true) &&
      (Services.prefs.getBoolPref("devtools.everOpened", false) ||
        // Note: this is a legacy usecase, we will remove it in bug 1695257,
        // once existing users have had time to set devtools.everOpened
        // through normal use, and we've passed an ESR cycle (91).
        lazy.DevToolsShim.isDevToolsUser());

    this.showItem("context-viewsource", showViewSource);
    this.showItem("context-inspect", showInspect);

    this.showItem("context-inspect-a11y", showInspectA11Y);

    // View video depends on not having a standalone video.
    this.showItem(
      "context-viewvideo",
      this.onVideo && (!this.inSyntheticDoc || this.inFrame)
    );
    this.setItemAttr("context-viewvideo", "disabled", !this.mediaURL);
  }

  initMiscItems() {
    let { window, document } = this;
    // Use "Bookmark Link…" if on a link.
    let bookmarkPage = document.getElementById("context-bookmarkpage");
    this.showItem(
      bookmarkPage,
      !(
        this.isContentSelected ||
        this.onTextInput ||
        this.onLink ||
        this.onImage ||
        this.onVideo ||
        this.onAudio ||
        this.onCanvas ||
        this.inWebExtBrowser ||
        this.window.browsingContext.isDocumentPiP
      )
    );

    this.showItem(
      "context-bookmarklink",
      (this.onLink &&
        !this.onMailtoLink &&
        !this.onTelLink &&
        !this.onMozExtLink) ||
        this.onPlainTextLink
    );
    this.showItem("context-add-engine", this.shouldShowAddEngine());
    this.showItem("frame", this.inFrame);

    if (this.inFrame) {
      // To make it easier to debug the browser running with out-of-process iframes, we
      // display the process PID of the iframe in the context menu for the subframe.
      let frameOsPid =
        this.actor.manager.browsingContext.currentWindowGlobal.osPid;
      this.setItemAttr("context-frameOsPid", "label", "PID: " + frameOsPid);
    }

    this.showLookUpItem();
    this.showAndFormatSearchContextItem();
    this.showTranslateSelectionItem();
    this.showTranslatePageItem();
    this.showItem(
      "context-turn-on-highlight-menu",
      !(this.onLink || this.onPlainTextLink) &&
        this.isTextSelected &&
        !this.onTextInput &&
        lazy.GenAI.canTurnOnSelectionMenu(this.window)
    );
    if (this.onLink || this.onPlainTextLink) {
      this.showItem("context-ask-chat", false);
    } else {
      lazy.GenAI.buildAskChatMenu(document.getElementById("context-ask-chat"), {
        browser: this.browser,
        selectionInfo: this.selectionInfo,
        showItem: this.showItem.bind(this),
        source: "page",
      });
    }
    this.showItem(
      "context-create-aitab",
      lazy.AIWindowMenu.canShowAITabMenu(this.window, [this.browser.currentURI])
    );

    // srcdoc cannot be opened separately due to concerns about web
    // content with about:srcdoc in location bar masquerading as trusted
    // chrome/addon content.
    // No need to also test for this.inFrame as this is checked in the parent
    // submenu.
    this.showItem("context-showonlythisframe", !this.inSrcdocFrame);
    this.showItem("context-openframeintab", !this.inSrcdocFrame);
    this.showItem("context-openframe", !this.inSrcdocFrame);
    this.showItem("context-bookmarkframe", !this.inSrcdocFrame);
    this.showItem("context-printframe", lazy.gPrintEnabled);
    this.showItem("print-frame-sep", lazy.gPrintEnabled);

    // Hide menu entries for images, show otherwise
    if (this.inFrame) {
      this.viewFrameSourceElement.hidden =
        !lazy.BrowserUtils.mimeTypeIsTextBased(
          this.target.ownerDocument.contentType
        );
    }

    // BiDi UI
    this.showItem(
      "context-bidi-text-direction-toggle",
      this.onTextInput && !this.onNumeric && window.top.gBidiUI
    );
    this.showItem(
      "context-bidi-page-direction-toggle",
      !this.onTextInput && window.top.gBidiUI
    );
  }

  initSpellingItems() {
    let { document } = this;
    let { InlineSpellCheckerUI } = this.window;
    var canSpell =
      InlineSpellCheckerUI.canSpellCheck &&
      !InlineSpellCheckerUI.initialSpellCheckPending &&
      this.canSpellCheck;
    let showDictionaries = canSpell && InlineSpellCheckerUI.enabled;
    var onMisspelling = InlineSpellCheckerUI.overMisspelling;
    var showUndo = canSpell && InlineSpellCheckerUI.canUndo();
    this.showItem("spell-check-enabled", canSpell);
    document
      .getElementById("spell-check-enabled")
      .toggleAttribute("checked", canSpell && InlineSpellCheckerUI.enabled);

    this.showItem("spell-add-to-dictionary", onMisspelling);
    this.showItem("spell-undo-add-to-dictionary", showUndo);

    // suggestion list
    if (onMisspelling) {
      var suggestionsSeparator = document.getElementById(
        "spell-add-to-dictionary"
      );
      var numsug = InlineSpellCheckerUI.addSuggestionsToMenu(
        suggestionsSeparator.parentNode,
        suggestionsSeparator,
        this.spellSuggestions
      );
      this.showItem("spell-no-suggestions", numsug == 0);
    } else {
      this.showItem("spell-no-suggestions", false);
    }

    // dictionary list
    this.showItem("spell-dictionaries", showDictionaries);
    if (canSpell) {
      var dictMenu = document.getElementById("spell-dictionaries-menu");
      var dictSep = document.getElementById("spell-language-separator");
      InlineSpellCheckerUI.addDictionaryListToMenu(dictMenu, dictSep);
      this.showItem("spell-add-dictionaries-main", false);
    } else if (this.onSpellcheckable) {
      // when there is no spellchecker but we might be able to spellcheck
      // add the add to dictionaries item. This will ensure that people
      // with no dictionaries will be able to download them
      this.showItem("spell-add-dictionaries-main", showDictionaries);
    } else {
      this.showItem("spell-add-dictionaries-main", false);
    }
  }

  initClipboardItems() {
    // Copy depends on whether there is selected text.
    // Enabling this context menu item is now done through the global
    // command updating system
    // this.setItemAttr( "context-copy", "disabled", !this.isTextSelected() );
    this.window.goUpdateGlobalEditMenuItems();

    this.showItem("context-undo", this.onTextInput);
    this.showItem("context-redo", this.onTextInput);
    this.showItem("context-cut", this.onTextInput);

    // On a link, only show Copy if the user made a selection,
    // and the selection includes the link.
    const canShowCopy =
      this.onTextInput ||
      (this.isContentSelected &&
        (!this.onLink || this.userSelectionIncludesLink));
    if (canShowCopy) {
      let copyItem = this.document.getElementById("context-copy");
      // For selected links and plain text links outside of inputs, move Copy
      // below "Copy Link" and "Copy Clean Link", labelled "Copy Selection".
      // Otherwise, keep it with other items.
      const isLinkSelection =
        this.isContentSelected &&
        (this.onLink || this.onPlainTextLink) &&
        !this.onTextInput;
      if (isLinkSelection) {
        this.document.getElementById("context-sep-copylink").before(copyItem);
      } else {
        this.document.getElementById("context-paste").before(copyItem);
      }
      this.document.l10n.setAttributes(
        copyItem,
        isLinkSelection
          ? "main-context-menu-copy-selection"
          : "text-action-copy"
      );
    }
    this.showItem("context-copy", canShowCopy);

    this.showItem("context-paste", this.onTextInput);
    this.showItem("context-paste-no-formatting", this.isDesignMode);
    this.showItem("context-delete", this.onTextInput);
    this.showItem(
      "context-selectall",
      !(
        this.onLink ||
        this.onImage ||
        this.onVideo ||
        this.onAudio ||
        this.inSyntheticDoc
      ) || this.isDesignMode
    );

    // XXX dr
    // ------
    // nsDocumentViewer.cpp has code to determine whether we're
    // on a link or an image. we really ought to be using that...

    // Copy email link depends on whether we're on an email link.
    this.showItem("context-copyemail", this.onMailtoLink);

    // Copy phone link depends on whether we're on a phone link.
    this.showItem("context-copyphone", this.onTelLink);

    // Copy link location depends on whether we're on a non-mailto link.
    this.showItem(
      "context-copylink",
      this.onLink && !this.onMailtoLink && !this.onTelLink
    );

    // Showing "Copy Clean link" depends on whether the strip-on-share feature is enabled
    // and the user is selecting a URL
    this.showItem(
      "context-stripOnShareLink",
      lazy.STRIP_ON_SHARE_ENABLED &&
        (this.onLink || this.onPlainTextLink) &&
        !this.onMailtoLink &&
        !this.onTelLink &&
        !this.onMozExtLink &&
        !this.isSecureAboutPage()
    );

    let disabledAttr = this.#canStripParams() ? null : true;
    this.setItemAttr("context-stripOnShareLink", "disabled", disabledAttr);

    this.showItem("context-copyvideourl", this.onVideo);
    this.showItem("context-copyaudiourl", this.onAudio);
    this.setItemAttr("context-copyvideourl", "disabled", !this.mediaURL);
    this.setItemAttr("context-copyaudiourl", "disabled", !this.mediaURL);
  }

  initMediaPlayerItems() {
    var onMedia = this.onVideo || this.onAudio;
    // Several mutually exclusive items... play/pause, mute/unmute, show/hide
    this.showItem(
      "context-media-play",
      onMedia && (this.target.paused || this.target.ended)
    );
    this.showItem(
      "context-media-pause",
      onMedia && !this.target.paused && !this.target.ended
    );
    this.showItem("context-media-mute", onMedia && !this.target.muted);
    this.showItem("context-media-unmute", onMedia && this.target.muted);
    this.showItem(
      "context-media-playbackrate",
      onMedia && this.target.duration != Number.POSITIVE_INFINITY
    );
    this.showItem("context-media-loop", onMedia);
    this.showItem(
      "context-media-showcontrols",
      onMedia && !this.target.controls
    );
    this.showItem(
      "context-media-hidecontrols",
      this.target.controls &&
        (this.onVideo || (this.onAudio && !this.inSyntheticDoc))
    );
    this.showItem(
      "context-video-fullscreen",
      this.onVideo && !this.target.ownerDocument.fullscreen
    );
    {
      let shouldDisplay =
        Services.prefs.getBoolPref(
          "media.videocontrols.picture-in-picture.enabled"
        ) &&
        this.onVideo &&
        !this.target.ownerDocument.fullscreen &&
        this.target.readyState > 0;
      this.showItem("context-video-pictureinpicture", shouldDisplay);
    }
    this.showItem("context-media-eme-learnmore", this.onDRMMedia);

    // Disable them when there isn't a valid media source loaded.
    if (onMedia) {
      this.setItemAttr(
        "context-media-playbackrate-050x",
        "checked",
        this.target.playbackRate == 0.5
      );
      this.setItemAttr(
        "context-media-playbackrate-100x",
        "checked",
        this.target.playbackRate == 1.0
      );
      this.setItemAttr(
        "context-media-playbackrate-125x",
        "checked",
        this.target.playbackRate == 1.25
      );
      this.setItemAttr(
        "context-media-playbackrate-150x",
        "checked",
        this.target.playbackRate == 1.5
      );
      this.setItemAttr(
        "context-media-playbackrate-200x",
        "checked",
        this.target.playbackRate == 2.0
      );
      this.setItemAttr("context-media-loop", "checked", this.target.loop);
      var hasError =
        this.target.error != null ||
        this.target.networkState == this.target.NETWORK_NO_SOURCE;
      this.setItemAttr("context-media-play", "disabled", hasError);
      this.setItemAttr("context-media-pause", "disabled", hasError);
      this.setItemAttr("context-media-mute", "disabled", hasError);
      this.setItemAttr("context-media-unmute", "disabled", hasError);
      this.setItemAttr("context-media-playbackrate", "disabled", hasError);
      this.setItemAttr("context-media-playbackrate-050x", "disabled", hasError);
      this.setItemAttr("context-media-playbackrate-100x", "disabled", hasError);
      this.setItemAttr("context-media-playbackrate-125x", "disabled", hasError);
      this.setItemAttr("context-media-playbackrate-150x", "disabled", hasError);
      this.setItemAttr("context-media-playbackrate-200x", "disabled", hasError);
      this.setItemAttr("context-media-showcontrols", "disabled", hasError);
      this.setItemAttr("context-media-hidecontrols", "disabled", hasError);
      if (this.onVideo) {
        let canSaveSnapshot =
          !this.onDRMMedia &&
          this.target.readyState >= this.target.HAVE_CURRENT_DATA;
        this.setItemAttr(
          "context-video-saveimage",
          "disabled",
          !canSaveSnapshot
        );
        this.setItemAttr("context-video-fullscreen", "disabled", hasError);
        this.setItemAttr(
          "context-video-pictureinpicture",
          "checked",
          this.onPiPVideo
        );
        this.setItemAttr(
          "context-video-pictureinpicture",
          "disabled",
          !this.onPiPVideo && hasError
        );
      }
    }
  }

  initPasswordManagerItems() {
    let { document } = this;
    let showUseSavedLogin = false;
    let showGenerate = false;
    let showManage = false;
    let enableGeneration = Services.logins.isLoggedIn;
    try {
      // If we could not find a password field we don't want to
      // show the form fill, manage logins and the password generation items.
      if (!this.isLoginForm()) {
        return;
      }
      showManage = !lazy.VIEW_PASSWORDS_DISABLED;

      // Disable the fill option if the user hasn't unlocked with their primary password
      // or if the password field or target field are disabled.
      // XXX: Bug 1529025 to maybe respect signon.rememberSignons.
      let loginFillInfo = this.contentData?.loginFillInfo;
      let disableFill =
        !Services.logins.isLoggedIn ||
        loginFillInfo?.passwordField.disabled ||
        loginFillInfo?.activeField.disabled;
      this.setItemAttr("fill-login", "disabled", disableFill);

      let onPasswordLikeField = PASSWORD_FIELDNAME_HINTS.includes(
        loginFillInfo.activeField.fieldNameHint
      );

      // Set the correct label for the fill menu
      let fillMenu = document.getElementById("fill-login");
      document.l10n.setAttributes(
        fillMenu,
        "main-context-menu-use-saved-password"
      );

      let documentURI = this.contentData?.documentURIObject;
      let formOrigin = lazy.LoginHelper.getLoginOrigin(documentURI?.spec);
      let isGeneratedPasswordEnabled =
        lazy.LoginHelper.generationAvailable &&
        lazy.LoginHelper.generationEnabled;
      showGenerate =
        onPasswordLikeField &&
        isGeneratedPasswordEnabled &&
        Services.logins.getLoginSavingEnabled(formOrigin);

      if (disableFill) {
        showUseSavedLogin = true;

        // No need to update the submenu if the fill item is disabled.
        return;
      }

      // Update sub-menu items.
      this.#passwordItemsAbortController = new AbortController();
      this.#passwordItemsReady = this.updatePasswordManagerSubMenuItems(
        document,
        formOrigin,
        this.#passwordItemsAbortController.signal
      );
    } finally {
      const documentURI = this.contentData?.documentURIObject;
      const showRelay =
        this.contentData?.context.showRelay &&
        lazy.LoginHelper.getLoginOrigin(documentURI?.spec);

      this.showItem("fill-login", showUseSavedLogin);
      this.showItem("fill-login-generated-password", showGenerate);
      this.showItem("use-relay-mask", showRelay);
      this.showItem("manage-saved-logins", showManage);
      this.setItemAttr(
        "fill-login-generated-password",
        "disabled",
        !enableGeneration
      );
      this.setItemAttr(
        "passwordmgr-items-separator",
        "ensureHidden",
        showUseSavedLogin || showGenerate || showManage || showRelay
          ? null
          : true
      );
    }
  }

  /**
   * Settles once the password manager items are done being filled in, which
   * happens after the menu is already shown. Tests await this instead of
   * assuming the lookup won the race against `popupshown`.
   *
   * @type {Promise<void>}
   */
  get passwordItemsReady() {
    return this.#passwordItemsReady;
  }

  /**
   * @param {Document} document
   *        The context menu owner document.
   * @param {string} formOrigin
   *        Origin of the document the menu was opened on.
   * @param {AbortSignal} signal
   *        Signalled when the menu these items were looked up for is gone.
   */
  async updatePasswordManagerSubMenuItems(document, formOrigin, signal) {
    const fragment = await lazy.LoginManagerContextMenu.addLoginsToMenu(
      this.targetIdentifier,
      this.browser,
      formOrigin
    );

    // The menu was dismissed while the logins were being looked up. Appending
    // now would leave the items behind for whatever the menu shows next.
    if (!fragment || signal.aborted) {
      return;
    }

    let popup = document.getElementById("fill-login-popup");
    popup.appendChild(fragment);

    this.showItem("fill-login", true);

    this.setItemAttr("passwordmgr-items-separator", "ensureHidden", null);
  }

  initSyncItems() {
    this.window.gSync.updateContentContextMenu(this);
  }

  initViewSourceItems() {
    const showViewSourceItem = (id, check) => {
      const fullId = `context-viewsource-${id}`;
      this.showItem(fullId, onViewSource);
      if (!onViewSource) {
        return;
      }
      this.setItemAttr(fullId, "checked", check());
    };

    const onViewSource =
      !!this.browser.browsingContext.currentWindowGlobal?.documentURI?.schemeIs(
        "view-source"
      );

    showViewSourceItem("goToLine", () => false);
    showViewSourceItem("wrapLongLines", () =>
      Services.prefs.getBoolPref("view_source.wrap_long_lines", false)
    );
    showViewSourceItem("highlightSyntax", () =>
      Services.prefs.getBoolPref("view_source.syntax_highlight", false)
    );
  }

  // Iterate over the visible items on the menu and its submenus and
  // hide any duplicated separators next to each other.
  // The attribute "ensureHidden" will override this process and keep a particular separator hidden in special cases.
  showHideSeparators(aPopup) {
    let lastVisibleSeparator = null;
    let count = 0;
    for (let menuItem of aPopup.children) {
      // Skip any items that were added by the page menu.
      if (menuItem.hasAttribute("generateditemid")) {
        count++;
        continue;
      }

      if (menuItem.localName == "menuseparator") {
        // Individual separators can have the `ensureHidden` attribute added to avoid them
        // becoming visible. We also set `count` to 0 below because otherwise the
        // next separator would be made visible, with the same visual effect.
        if (!count || menuItem.hasAttribute("ensureHidden")) {
          menuItem.hidden = true;
        } else {
          menuItem.hidden = false;
          lastVisibleSeparator = menuItem;
        }

        count = 0;
      } else if (!menuItem.hidden) {
        if (menuItem.localName == "menu" && menuItem.menupopup) {
          this.showHideSeparators(menuItem.menupopup);
        } else if (menuItem.localName == "menugroup") {
          this.showHideSeparators(menuItem);
        }
        count++;
      }
    }

    // If count is 0 yet lastVisibleSeparator is set, then there must be a separator
    // visible at the end of the menu, so hide it. Note that there could be more than
    // one but this isn't handled here.
    if (!count && lastVisibleSeparator) {
      lastVisibleSeparator.hidden = true;
    }
  }

  shouldShowTakeScreenshot() {
    let shouldShow =
      lazy.ScreenshotsUtils.screenshotsEnabled &&
      this.inTabBrowser &&
      !this.onTextInput &&
      !this.onLink &&
      !this.onPlainTextLink &&
      !this.onAudio &&
      !this.onEditable &&
      !this.onPassword;

    return shouldShow;
  }

  initScreenshotItem() {
    let shouldShow = this.shouldShowTakeScreenshot();

    this.showItem("context-sep-screenshots", shouldShow);
    this.showItem("context-take-screenshot", shouldShow);

    let miniWindowItem = this.document.getElementById(
      "context-use-mini-window"
    );
    let showMiniWindow =
      shouldShow &&
      Services.prefs.getBoolPref("browser.mini-window.enabled", false) &&
      !this.document.documentElement.hasAttribute("mini-window");
    this.showItem(miniWindowItem, showMiniWindow);
    this.#setFeatureBadge(miniWindowItem, showMiniWindow, BADGE_TYPE.BETA);
  }

  initPasswordControlItems() {
    let shouldShow =
      this.onPassword && Services.policies.isAllowed("passwordReveal");
    if (shouldShow) {
      let revealPassword = this.document.getElementById(
        "context-reveal-password"
      );
      revealPassword.toggleAttribute("checked", this.passwordRevealed);
    }
    this.showItem("context-reveal-password", shouldShow);
  }

  toggleRevealPassword() {
    this.actor.toggleRevealPassword(this.targetIdentifier);
  }

  openPasswordManager() {
    lazy.LoginHelper.openPasswordManager(this.window, {
      entryPoint: "Contextmenu",
    });
  }

  useRelayMask() {
    const documentURI = this.contentData?.documentURIObject;
    const aOrigin = lazy.LoginHelper.getLoginOrigin(documentURI?.spec);
    this.actor.useRelayMask(this.targetIdentifier, aOrigin);
  }

  useGeneratedPassword() {
    lazy.LoginManagerContextMenu.useGeneratedPassword(this.targetIdentifier);
  }

  isLoginForm() {
    let loginFillInfo = this.contentData?.loginFillInfo;
    let documentURI = this.contentData?.documentURIObject;

    // If we could not find a password field or this is not a username-only
    // form, then don't treat this as a login form.
    return (
      (loginFillInfo?.passwordField?.found ||
        loginFillInfo?.activeField.fieldNameHint == USERNAME_FIELDNAME_HINT) &&
      !documentURI?.schemeIs("about") &&
      this.browser.contentPrincipal.spec != "resource://pdf.js/web/viewer.html"
    );
  }

  inspectNode() {
    return lazy.DevToolsShim.inspectNode(
      this.window.gBrowser.selectedTab,
      this.targetIdentifier
    );
  }

  inspectA11Y() {
    return lazy.DevToolsShim.inspectA11Y(
      this.window.gBrowser.selectedTab,
      this.targetIdentifier
    );
  }

  _openLinkInParameters(extra) {
    let params = {
      charset: this.contentData.charSet,
      originPrincipal: this.principal,
      originStoragePrincipal: this.storagePrincipal,
      triggeringPrincipal: this.principal,
      triggeringRemoteType: this.remoteType,
      policyContainer: this.policyContainer,
      frameID: this.contentData.frameID,
      hasValidUserGestureActivation: true,
      textDirectiveUserActivation: true,
    };
    for (let p in extra) {
      params[p] = extra[p];
    }

    let referrerInfo = this.onLink
      ? this.contentData.linkReferrerInfo
      : this.contentData.referrerInfo;
    // If we want to change userContextId, we must be sure that we don't
    // propagate the referrer.
    if (
      ("userContextId" in params &&
        params.userContextId != this.contentData.userContextId) ||
      this.onPlainTextLink
    ) {
      referrerInfo = new lazy.ReferrerInfo(
        referrerInfo.referrerPolicy,
        false,
        referrerInfo.originalReferrer
      );
    }

    params.referrerInfo = referrerInfo;
    return params;
  }

  _getGlobalHistoryOptions() {
    if (this.isSponsoredLink) {
      return {
        globalHistoryOptions: {
          triggeringSponsoredURL: this.linkURL,
          triggeringSource: "newtab",
        },
      };
    } else if (this.browser.hasAttribute("triggeringSponsoredURL")) {
      return {
        globalHistoryOptions: {
          triggeringSponsoredURL: this.browser.getAttribute(
            "triggeringSponsoredURL"
          ),
          triggeringSponsoredURLVisitTimeMS: this.browser.getAttribute(
            "triggeringSponsoredURLVisitTimeMS"
          ),
          triggeringSource: this.browser.getAttribute("triggeringSource"),
        },
      };
    }
    return {};
  }

  // Open linked-to URL in a new window.
  openLink() {
    const params = this._getGlobalHistoryOptions();

    this.window.openLinkIn(
      this.linkURL,
      "window",
      this._openLinkInParameters(params)
    );
  }

  // Open linked-to URL in a new private window.
  openLinkInPrivateWindow() {
    this.window.openLinkIn(
      this.linkURL,
      "window",
      this._openLinkInParameters({ private: true })
    );
  }

  // Open linked-to URL in a new smart window.
  openLinkInSmartWindow() {
    const params = this._getGlobalHistoryOptions();
    this.window.openLinkIn(
      this.linkURL,
      "window",
      this._openLinkInParameters({ ...params, aiWindow: true })
    );
  }

  // Open linked-to URL in a new tab.
  openLinkInTab(event) {
    let params = {
      userContextId: parseInt(event.target.getAttribute("data-usercontextid")),
      eventDetail: { containerSource: "content_context_menu" },
      ...this._getGlobalHistoryOptions(),
    };

    this.window.openLinkIn(
      this.linkURL,
      "tab",
      this._openLinkInParameters(params)
    );
  }

  // Open linked-to URL in a new split view
  openLinkInSplitView() {
    let win = this.window;
    let currentTab = win.gBrowser.getTabForBrowser(this.browser);
    let userContextId = currentTab ? currentTab.userContextId : 0;
    let params = {
      userContextId,
      ...this._getGlobalHistoryOptions(),
      inBackground: false,
      resolveOnNewTabCreated: browser => {
        let linkTab = win.gBrowser.getTabForBrowser(browser);
        if (linkTab && currentTab) {
          win.gBrowser.addTabSplitView([currentTab, linkTab], {
            insertBefore: currentTab,
          });
          win.gBrowser.selectedTab = linkTab;
        }
      },
    };

    win.openLinkIn(this.linkURL, "tab", this._openLinkInParameters(params));
  }

  // Open linked-to URL in a new mini window.
  openLinkInMiniWindow() {
    lazy.MiniWindowManager.openURL(
      this.window,
      this.linkURL,
      "link_context_menu",
      this._openLinkInParameters({
        userContextId: this.contentData.userContextId,
        ...this._getGlobalHistoryOptions(),
      })
    );
  }

  // open URL in current tab
  openLinkInCurrent() {
    this.window.openLinkIn(
      this.linkURL,
      "current",
      this._openLinkInParameters()
    );
  }

  // Open frame in a new tab.
  openFrameInTab() {
    this.window.openLinkIn(this.contentData.docLocation, "tab", {
      charset: this.contentData.charSet,
      triggeringPrincipal: this.browser.contentPrincipal,
      policyContainer: this.browser.policyContainer,
      referrerInfo: this.contentData.frameReferrerInfo,
    });
  }

  // Reload clicked-in frame.
  reloadFrame(aEvent) {
    let forceReload = aEvent.shiftKey;
    this.actor.reloadFrame(this.targetIdentifier, forceReload);
  }

  // Open clicked-in frame in its own window.
  openFrame() {
    this.window.openLinkIn(this.contentData.docLocation, "window", {
      charset: this.contentData.charSet,
      triggeringPrincipal: this.browser.contentPrincipal,
      policyContainer: this.browser.policyContainer,
      referrerInfo: this.contentData.frameReferrerInfo,
    });
  }

  // Open clicked-in frame in the same window.
  showOnlyThisFrame() {
    this.window.urlSecurityCheck(
      this.contentData.docLocation,
      this.browser.contentPrincipal,
      Ci.nsIScriptSecurityManager.DISALLOW_SCRIPT
    );
    this.window.openWebLinkIn(this.contentData.docLocation, "current", {
      referrerInfo: this.contentData.frameReferrerInfo,
      triggeringPrincipal: this.browser.contentPrincipal,
    });
  }

  takeScreenshot() {
    Services.obs.notifyObservers(
      this.window,
      "menuitem-screenshot",
      "ContextMenu"
    );
  }

  useMiniWindow() {
    lazy.ScreenshotsUtils.toggle(this.browser, "MiniWindowContextMenu", {
      mode: lazy.SELECTION_MODES.MINI_WINDOW,
    });
  }

  // View Partial Source
  viewPartialSource() {
    let { browser } = this;
    let openSelectionFn = async () => {
      let tabBrowser = this.window.gBrowser;
      let relatedToCurrent = tabBrowser?.selectedBrowser === browser;
      const inNewWindow = !Services.prefs.getBoolPref("view_source.tab");
      // In the case of popups, we need to find a non-popup browser window.
      // We might also not have a tabBrowser reference (if this isn't in a
      // a tabbrowser scope) or might have a fake/stub tabbrowser reference
      // (in the sidebar). Deal with those cases:
      if (!tabBrowser || !tabBrowser.addTab || !this.window.toolbar.visible) {
        // This returns only non-popup browser windows by default.
        let browserWindow =
          lazy.BrowserWindowTracker.getTopWindow() ??
          (await lazy.BrowserWindowTracker.promiseOpenWindow());
        tabBrowser = browserWindow.gBrowser;
      }

      let tab = tabBrowser.addTab("about:blank", {
        relatedToCurrent,
        inBackground: inNewWindow,
        skipAnimation: inNewWindow,
        triggeringPrincipal:
          Services.scriptSecurityManager.getSystemPrincipal(),
      });
      const viewSourceBrowser = tabBrowser.getBrowserForTab(tab);
      if (inNewWindow) {
        tabBrowser.hideTab(tab);
        tabBrowser.replaceTabsWithWindow(tab);
      }
      return viewSourceBrowser;
    };

    this.window.gViewSourceUtils.viewPartialSourceInBrowser(
      this.actor.browsingContext,
      openSelectionFn
    );
  }

  // Open new "view source" window with the frame's URL.
  viewFrameSource() {
    this.window.BrowserCommands.viewSourceOfDocument({
      browser: this.browser,
      URL: this.contentData.docLocation,
      outerWindowID: this.frameOuterWindowID,
    });
  }

  viewInfo() {
    this.window.BrowserCommands.pageInfo(
      this.contentData.docLocation,
      null,
      null,
      null,
      this.browser
    );
  }

  viewImageInfo() {
    this.window.BrowserCommands.pageInfo(
      this.contentData.docLocation,
      "mediaTab",
      this.imageInfo,
      null,
      this.browser
    );
  }

  viewImageDesc(e) {
    this.window.urlSecurityCheck(
      this.imageDescURL,
      this.principal,
      Ci.nsIScriptSecurityManager.DISALLOW_SCRIPT
    );
    this.window.openUILink(this.imageDescURL, e, {
      referrerInfo: this.contentData.referrerInfo,
      triggeringPrincipal: this.principal,
      triggeringRemoteType: this.remoteType,
      policyContainer: this.policyContainer,
    });
  }

  viewFrameInfo() {
    this.window.BrowserCommands.pageInfo(
      this.contentData.docLocation,
      null,
      null,
      this.actor.browsingContext,
      this.browser
    );
  }

  reloadImage() {
    this.window.urlSecurityCheck(
      this.mediaURL,
      this.principal,
      Ci.nsIScriptSecurityManager.DISALLOW_SCRIPT
    );
    this.actor.reloadImage(this.targetIdentifier);
  }

  async #canvasToBlobURL(targetIdentifier) {
    let blobURL = await this.actor.canvasToBlobURL(targetIdentifier);

    if (!ChromeUtils.isBlobURLValid(this.principal, blobURL)) {
      throw new Error("Invalid blob: URL: " + blobURL);
    }

    return blobURL;
  }

  copyCanvasImage() {
    this.actor
      .canvasToBlob(this.targetIdentifier)
      .then(blob => blob.arrayBuffer())
      .then(arrayBuffer => {
        lazy.BrowserUtils.copyImageToClipboard(arrayBuffer);
      }, console.error);
  }

  // Change current window to the URL of the image, video, or audio.
  viewMedia(e) {
    let where = lazy.BrowserUtils.whereToOpenLink(e, false, false);
    if (where == "current") {
      where = "tab";
    }
    let referrerInfo = this.contentData.referrerInfo;
    let systemPrincipal = Services.scriptSecurityManager.getSystemPrincipal();
    if (this.onCanvas) {
      this.#canvasToBlobURL(this.targetIdentifier).then(blobURL => {
        this.window.openLinkIn(blobURL, where, {
          referrerInfo,
          triggeringPrincipal: systemPrincipal,
        });
      }, console.error);
    } else {
      const principal = isContentAccessibleResource(this.mediaURL)
        ? systemPrincipal
        : this.principal;

      this.window.urlSecurityCheck(
        this.mediaURL,
        principal,
        Ci.nsIScriptSecurityManager.DISALLOW_SCRIPT
      );

      // Default to opening in a new tab.
      this.window.openLinkIn(this.mediaURL, where, {
        referrerInfo,
        forceAllowDataURI: true,
        triggeringPrincipal: principal,
        triggeringRemoteType: this.remoteType,
        policyContainer: this.policyContainer,
      });
    }
  }

  saveVideoFrameAsImage() {
    let isPrivate = lazy.PrivateBrowsingUtils.isBrowserPrivate(this.browser);

    let aName = "";
    if (this.mediaURL) {
      try {
        let uri = this.window.makeURI(this.mediaURL);
        let url = uri.QueryInterface(Ci.nsIURL);
        if (url.fileBaseName) {
          aName = decodeURI(url.fileBaseName) + ".jpg";
        }
      } catch (e) {}
    }
    if (!aName) {
      aName = "snapshot.jpg";
    }

    // Cache this because we fetch the data async
    let referrerInfo = this.contentData.referrerInfo;
    let cookieJarSettings = this.contentData.cookieJarSettings;

    this.actor.saveVideoFrameAsImage(this.targetIdentifier).then(dataURL => {
      // FIXME can we switch this to a blob URL?
      this.window.internalSave(
        dataURL,
        null, // originalURL
        null, // document
        aName,
        null, // content disposition
        "image/jpeg", // content type - keep in sync with ContextMenuChild!
        true, // bypass cache
        "SaveImageTitle",
        null, // chosen data
        referrerInfo,
        cookieJarSettings,
        null, // initiating doc
        false, // don't skip prompt for where to save
        null, // cache key
        isPrivate,
        this.principal
      );
    });
  }

  leaveDOMFullScreen() {
    this.document.exitFullscreen();
  }

  // Change current window to the URL of the background image.
  viewBGImage(e) {
    this.window.urlSecurityCheck(
      this.bgImageURL,
      this.principal,
      Ci.nsIScriptSecurityManager.DISALLOW_SCRIPT
    );

    this.window.openUILink(this.bgImageURL, e, {
      referrerInfo: this.contentData.referrerInfo,
      forceAllowDataURI: true,
      triggeringPrincipal: this.principal,
      triggeringRemoteType: this.remoteType,
      policyContainer: this.policyContainer,
    });
  }

  setDesktopBackground() {
    if (!Services.policies.isAllowed("setDesktopBackground")) {
      return;
    }

    this.actor
      .setAsDesktopBackground(this.targetIdentifier)
      .then(({ failed, dataURL }) => {
        if (failed) {
          return;
        }

        let image = this.document.createElementNS(
          "http://www.w3.org/1999/xhtml",
          "img"
        );
        image.src = dataURL;

        // Confirm since it's annoying if you hit this accidentally.
        const kDesktopBackgroundURL =
          "chrome://browser/content/setDesktopBackground.xhtml";

        if (AppConstants.platform == "macosx") {
          // On Mac, the Set Desktop Background window is not modal.
          // Don't open more than one Set Desktop Background window.
          let dbWin = Services.wm.getMostRecentWindow(
            "Shell:SetDesktopBackground"
          );
          if (dbWin) {
            dbWin.gSetBackground.init(image);
            dbWin.focus();
          } else {
            this.window.openDialog(
              kDesktopBackgroundURL,
              "",
              "centerscreen,chrome,dialog=no,dependent,resizable=no",
              image
            );
          }
        } else {
          // On non-Mac platforms, the Set Wallpaper dialog is modal.
          this.window.openDialog(
            kDesktopBackgroundURL,
            "",
            "centerscreen,chrome,dialog,modal,dependent",
            image
          );
        }
      });
  }

  // Save URL of clicked-on frame.
  saveFrame() {
    this.window.saveBrowser(this.browser, false, this.frameBrowsingContext);
  }

  // Helper function to wait for appropriate MIME-type headers and
  // then prompt the user with a file picker
  saveHelper(
    linkURL,
    linkText,
    dialogTitle,
    bypassCache,
    doc,
    referrerInfo,
    cookieJarSettings,
    windowID,
    linkDownload,
    isContentWindowPrivate
  ) {
    // an object to proxy the data through to
    // nsIExternalHelperAppService.doContent, which will wait for the
    // appropriate MIME-type headers and then prompt the user with a
    // file picker
    function saveAsListener(principal, aWindow) {
      this._triggeringPrincipal = principal;
      this._window = aWindow;
    }
    saveAsListener.prototype = {
      extListener: null,

      onStartRequest: function saveLinkAs_onStartRequest(aRequest) {
        // if the timer fired, the error status will have been caused by that,
        // and we'll be restarting in onStopRequest, so no reason to notify
        // the user
        if (aRequest.status == Cr.NS_ERROR_SAVE_LINK_AS_TIMEOUT) {
          return;
        }

        timer.cancel();

        // some other error occured; notify the user...
        if (!Components.isSuccessCode(aRequest.status)) {
          try {
            const l10n = new Localization(["browser/downloads.ftl"], true);

            let msg = null;
            try {
              const channel = aRequest.QueryInterface(Ci.nsIChannel);
              const reason = channel.loadInfo.requestBlockingReason;
              if (
                reason == Ci.nsILoadInfo.BLOCKING_REASON_EXTENSION_WEBREQUEST
              ) {
                try {
                  const properties = channel.QueryInterface(Ci.nsIPropertyBag);
                  const id = properties.getProperty("cancelledByExtension");
                  msg = l10n.formatValueSync("downloads-error-blocked-by", {
                    extension: WebExtensionPolicy.getByID(id).name,
                  });
                } catch (err) {
                  // "cancelledByExtension" doesn't have to be available.
                  msg = l10n.formatValueSync("downloads-error-extension");
                }
              }
            } catch (ex) {}
            msg ??= l10n.formatValueSync("downloads-error-generic");

            const win = Services.wm.getOuterWindowWithId(windowID);
            const title = l10n.formatValueSync("downloads-error-alert-title");
            Services.prompt.alert(win, title, msg);
          } catch (ex) {}
          return;
        }

        let extHelperAppSvc = Cc[
          "@mozilla.org/uriloader/external-helper-app-service;1"
        ].getService(Ci.nsIExternalHelperAppService);
        let channel = aRequest.QueryInterface(Ci.nsIChannel);
        this.extListener = extHelperAppSvc.doContent(
          channel.contentType,
          aRequest,
          null,
          true,
          this._window
        );
        this.extListener.onStartRequest(aRequest);
      },

      onStopRequest: function saveLinkAs_onStopRequest(aRequest, aStatusCode) {
        if (aStatusCode == Cr.NS_ERROR_SAVE_LINK_AS_TIMEOUT) {
          // do it the old fashioned way, which will pick the best filename
          // it can without waiting.
          this._window.saveURL(
            linkURL,
            null,
            linkText,
            dialogTitle,
            bypassCache,
            false,
            referrerInfo,
            cookieJarSettings,
            doc,
            isContentWindowPrivate,
            this._triggeringPrincipal
          );
        }
        if (this.extListener) {
          this.extListener.onStopRequest(aRequest, aStatusCode);
        }
      },

      onDataAvailable: function saveLinkAs_onDataAvailable(
        aRequest,
        aInputStream,
        aOffset,
        aCount
      ) {
        this.extListener.onDataAvailable(
          aRequest,
          aInputStream,
          aOffset,
          aCount
        );
      },
    };

    function callbacks() {}
    callbacks.prototype = {
      getInterface: function sLA_callbacks_getInterface(aIID) {
        if (aIID.equals(Ci.nsIAuthPrompt) || aIID.equals(Ci.nsIAuthPrompt2)) {
          // If the channel demands authentication prompt, we must cancel it
          // because the save-as-timer would expire and cancel the channel
          // before we get credentials from user.  Both authentication dialog
          // and save as dialog would appear on the screen as we fall back to
          // the old fashioned way after the timeout.
          timer.cancel();
          channel.cancel(Cr.NS_ERROR_SAVE_LINK_AS_TIMEOUT);
        }
        throw Components.Exception("", Cr.NS_ERROR_NO_INTERFACE);
      },
    };

    // if it we don't have the headers after a short time, the user
    // won't have received any feedback from their click.  that's bad.  so
    // we give up waiting for the filename.
    function timerCallback() {}
    timerCallback.prototype = {
      notify: function sLA_timer_notify() {
        channel.cancel(Cr.NS_ERROR_SAVE_LINK_AS_TIMEOUT);
      },
    };

    // setting up a new channel for 'right click - save link as ...'
    var channel = lazy.NetUtil.newChannel({
      uri: this.window.makeURI(linkURL),
      loadingPrincipal: this.principal,
      contentPolicyType: Ci.nsIContentPolicy.TYPE_SAVEAS_DOWNLOAD,
      securityFlags: Ci.nsILoadInfo.SEC_ALLOW_CROSS_ORIGIN_INHERITS_SEC_CONTEXT,
    });

    if (linkDownload) {
      channel.contentDispositionFilename = linkDownload;
    }
    if (channel instanceof Ci.nsIPrivateBrowsingChannel) {
      let docIsPrivate = lazy.PrivateBrowsingUtils.isBrowserPrivate(
        this.browser
      );
      channel.setPrivate(docIsPrivate);
    }
    channel.notificationCallbacks = new callbacks();

    let flags = Ci.nsIChannel.LOAD_CALL_CONTENT_SNIFFERS;

    if (bypassCache) {
      flags |= Ci.nsIRequest.LOAD_BYPASS_CACHE;
    }

    if (channel instanceof Ci.nsICachingChannel) {
      flags |= Ci.nsICachingChannel.LOAD_BYPASS_LOCAL_CACHE_IF_BUSY;
    }

    channel.loadFlags |= flags;

    if (channel instanceof Ci.nsIHttpChannel) {
      channel.referrerInfo = referrerInfo;
      if (channel instanceof Ci.nsIHttpChannelInternal) {
        channel.forceAllowThirdPartyCookie = true;
      }

      channel.loadInfo.cookieJarSettings = cookieJarSettings;
    }

    // fallback to the old way if we don't see the headers quickly
    var timeToWait = Services.prefs.getIntPref(
      "browser.download.saveLinkAsFilenameTimeout"
    );
    var timer = Cc["@mozilla.org/timer;1"].createInstance(Ci.nsITimer);
    timer.initWithCallback(
      new timerCallback(),
      timeToWait,
      timer.TYPE_ONE_SHOT
    );

    // kick off the channel with our proxy object as the listener
    channel.asyncOpen(new saveAsListener(this.principal, this.window));
  }

  // Save URL of clicked-on link.
  saveLink() {
    let referrerInfo = this.onLink
      ? this.contentData.linkReferrerInfo
      : this.contentData.referrerInfo;

    let isPrivate = lazy.PrivateBrowsingUtils.isBrowserPrivate(this.browser);
    this.saveHelper(
      this.linkURL,
      this.linkTextStr,
      null,
      true,
      this.ownerDoc,
      referrerInfo,
      this.contentData.cookieJarSettings,
      this.frameOuterWindowID,
      this.linkDownload,
      isPrivate
    );
  }

  // Backwards-compatibility wrapper
  saveImage() {
    if (this.onCanvas || this.onImage) {
      this.saveMedia();
    }
  }

  // Save URL of the clicked upon image, video, or audio.
  saveMedia() {
    let doc = this.ownerDoc;
    let isPrivate = lazy.PrivateBrowsingUtils.isBrowserPrivate(this.browser);
    let referrerInfo = this.contentData.referrerInfo;
    let cookieJarSettings = this.contentData.cookieJarSettings;
    if (this.onCanvas) {
      // Bypass cache, since it's a data: URL.
      this.#canvasToBlobURL(this.targetIdentifier).then(blobURL => {
        this.window.internalSave(
          blobURL,
          null, // originalURL
          null, // document
          "canvas.png",
          null, // content disposition
          "image/png", // #canvasToBlobURL uses image/png by default.
          true, // bypass cache
          "SaveImageTitle",
          null, // chosen data
          referrerInfo,
          cookieJarSettings,
          null, // initiating doc
          false, // don't skip prompt for where to save
          null, // cache key
          isPrivate,
          this.document.nodePrincipal /* system, because blob: */
        );
      }, console.error);
    } else if (this.onImage) {
      const principal = isContentAccessibleResource(this.mediaURL)
        ? Services.scriptSecurityManager.getSystemPrincipal()
        : this.principal;

      this.window.urlSecurityCheck(this.mediaURL, principal);
      this.window.internalSave(
        this.mediaURL,
        null, // originalURL
        null, // document
        null, // file name; we'll take it from the URL
        this.contentData.contentDisposition,
        this.contentData.contentType,
        false, // do not bypass the cache
        "SaveImageTitle",
        null, // chosen data
        referrerInfo,
        cookieJarSettings,
        null, // initiating doc
        false, // don't skip prompt for where to save
        null, // cache key
        isPrivate,
        principal
      );
    } else if (this.onVideo || this.onAudio) {
      let defaultFileName = "";
      if (this.mediaURL.startsWith("data")) {
        // Use default file name "Untitled" for data URIs
        defaultFileName =
          this.window.ContentAreaUtils.stringBundle.GetStringFromName(
            "UntitledSaveFileName"
          );
      }

      var dialogTitle = this.onVideo ? "SaveVideoTitle" : "SaveAudioTitle";
      this.saveHelper(
        this.mediaURL,
        null,
        dialogTitle,
        false,
        doc,
        referrerInfo,
        cookieJarSettings,
        this.frameOuterWindowID,
        defaultFileName,
        isPrivate
      );
    }
  }

  // Backwards-compatibility wrapper
  sendImage() {
    if (this.onCanvas || this.onImage) {
      this.sendMedia();
    }
  }

  sendMedia() {
    this.window.MailIntegration.sendMessage(this.mediaURL, "");
  }

  // Generate email address and put it on clipboard.
  copyEmail() {
    // Copy the comma-separated list of email addresses only.
    // There are other ways of embedding email addresses in a mailto:
    // link, but such complex parsing is beyond us.
    var url = this.linkURL;
    var qmark = url.indexOf("?");
    var addresses;

    // 7 == length of "mailto:"
    addresses = qmark > 7 ? url.substring(7, qmark) : url.substr(7);

    // Let's try to unescape it using a character set
    // in case the address is not ASCII.
    try {
      addresses = Services.textToSubURI.unEscapeURIForUI(addresses);
    } catch (ex) {
      // Do nothing.
    }

    lazy.clipboard.copyString(
      addresses,
      this.actor.manager.browsingContext.currentWindowGlobal
    );
  }

  // Extract phone and put it on clipboard
  copyPhone() {
    // Copies the phone number only. We won't be doing any complex parsing
    var url = this.linkURL;
    var phone = url.substr(4);

    // Let's try to unescape it using a character set
    // in case the phone number is not ASCII.
    try {
      phone = Services.textToSubURI.unEscapeURIForUI(phone);
    } catch (ex) {
      // Do nothing.
    }

    lazy.clipboard.copyString(
      phone,
      this.actor.manager.browsingContext.currentWindowGlobal
    );
  }

  copyLink(url = this.linkURL) {
    // If we're in a view source tab, remove the view-source: prefix
    let linkURL = url.replace(/^view-source:/, "");
    lazy.clipboard.copyString(
      linkURL,
      this.actor.manager.browsingContext.currentWindowGlobal
    );
  }

  previewLink(url = this.linkURL) {
    // If we're in a view-source tab, remove the view-source: prefix
    url = url.replace(/^view-source:/, "");
    lazy.LinkPreview.handleContextMenuClick(url, this);
  }

  /**
   * Copies a stripped version of a URI to the clipboard.
   * 'Stripped' means that query parameters for tracking/ link decoration
   * that are known to us will be removed from the URI.
   */
  copyStrippedLink(uri = this.linkURI) {
    if (!uri) {
      return;
    }
    let strippedLinkURL = lazy.BrowserUtils.getExposableURI(uri, {
      stripTracking: true,
    }).displaySpec;
    lazy.clipboard.copyString(
      strippedLinkURL,
      this.actor.manager.browsingContext.currentWindowGlobal
    );
  }

  async addSearchFieldAsEngine() {
    let { url, formData, charset, method } =
      await this.actor.getSearchFieldEngineData(this.targetIdentifier);

    for (let value of formData.values()) {
      if (typeof value != "string") {
        throw new Error("Non-string values are not supported.");
      }
    }

    let { engineInfo } = await this.window.gDialogBox.open(
      "chrome://browser/content/search/addEngine.xhtml",
      {
        mode: "FORM",
        title: true,
        nameTemplate: Services.io.newURI(url).host,
      }
    );

    // If the user saved, engineInfo contains `name` and `alias`.
    // Otherwise, it's undefined.
    if (engineInfo) {
      let searchEngine = await lazy.SearchService.addUserEngine({
        name: engineInfo.name,
        alias: engineInfo.alias,
        url,
        params: new URLSearchParams(formData),
        charset,
        method,
      });

      this.window.gURLBar.search("", { searchEngine });
    }
  }

  /**
   * Utilities
   */

  /**
   * Show/hide one item (specified via name or the item element itself).
   * If the element is not found, then this function finishes silently.
   *
   * @param {Element | string} aItemOrId The item element or the name of the element
   *                                   to show.
   * @param {boolean} aShow Set to true to show the item, false to hide it.
   */
  showItem(aItemOrId, aShow) {
    var item =
      aItemOrId.constructor == String
        ? this.document.getElementById(aItemOrId)
        : aItemOrId;
    if (item) {
      item.hidden = !aShow;
    }
  }

  // Set given attribute of specified context-menu item.  If the
  // value is null, then it removes the attribute (which works
  // nicely for the disabled attribute).
  setItemAttr(aID, aAttr, aVal) {
    var elem = this.document.getElementById(aID);
    if (!elem) {
      return;
    }
    if (aVal == null) {
      // null indicates attr should be removed.
      elem.removeAttribute(aAttr);
      return;
    }
    if (typeof aVal == "boolean") {
      // TODO(emilio): Replace this with toggleAttribute, but needs test fixes.
      if (aVal) {
        elem.setAttribute(aAttr, aVal);
      } else {
        elem.removeAttribute(aAttr);
      }
      return;
    }
    // Set attr=val.
    elem.setAttribute(aAttr, aVal);
  }

  // Temporary workaround for DOM api not yet implemented by XUL nodes.
  cloneNode(aItem) {
    // Create another element like the one we're cloning.
    var node = this.document.createElement(aItem.tagName);

    // Copy attributes from argument item to the new one.
    var attrs = aItem.attributes;
    for (var i = 0; i < attrs.length; i++) {
      var attr = attrs.item(i);
      node.setAttribute(attr.nodeName, attr.nodeValue);
    }

    // Voila!
    return node;
  }

  getLinkURI(url = this.linkURL) {
    try {
      return this.window.makeURI(url);
    } catch (ex) {
      // e.g. empty URL string
    }

    return null;
  }

  /**
   * Checks if there is a query parameter that can be stripped
   *
   * @returns {boolean}
   */
  #canStripParams(uri = this.linkURI) {
    if (!uri) {
      return false;
    }
    try {
      return lazy.QueryStringStripper.canStripForShare(uri);
    } catch (e) {
      console.warn("canStripForShare failed!", e);
      return false;
    }
  }

  /**
   * Checks if a webpage is a secure interal webpage
   *
   * @returns {boolean}
   */
  isSecureAboutPage() {
    let { currentURI } = this.browser;
    if (currentURI?.schemeIs("about")) {
      let module = lazy.E10SUtils.getAboutModule(currentURI);
      if (module) {
        let flags = module.getURIFlags(currentURI);
        return !!(flags & Ci.nsIAboutModule.IS_SECURE_CHROME_UI);
      }
    }
    return false;
  }

  // Kept for addon compat
  linkText() {
    return this.linkTextStr;
  }

  // Determines whether or not the separator with the specified ID should be
  // shown or not by determining if there are any non-hidden items between it
  // and the previous separator.
  shouldShowSeparator(aSeparatorID) {
    var separator = this.document.getElementById(aSeparatorID);
    if (separator) {
      var sibling = separator.previousSibling;
      while (sibling && sibling.localName != "menuseparator") {
        if (!sibling.hidden) {
          return true;
        }
        sibling = sibling.previousSibling;
      }
    }
    return false;
  }

  shouldShowAddEngine() {
    let uri = this.browser.currentURI;

    return (
      this.onTextInput &&
      this.onSearchField &&
      !this.isLoginForm() &&
      (uri.schemeIs("http") || uri.schemeIs("https")) &&
      Services.policies.isAllowed("installSearchEngine")
    );
  }

  addDictionaries() {
    var uri = Services.urlFormatter.formatURLPref(
      "browser.dictionaries.download.url"
    );

    var locale = "-";
    try {
      locale = Services.locale.acceptLanguages;
    } catch (e) {}

    var version = "-";
    try {
      version = Services.appinfo.version;
    } catch (e) {}

    uri = uri.replace(/%LOCALE%/, escape(locale)).replace(/%VERSION%/, version);

    var newWindowPref = Services.prefs.getIntPref(
      "browser.link.open_newwindow"
    );
    var where = newWindowPref == 3 ? "tab" : "window";

    this.window.openTrustedLinkIn(uri, where);
  }

  bookmarkThisPage() {
    this.window.top.PlacesCommandHook.bookmarkPage().catch(console.error);
  }

  bookmarkLink() {
    this.window.top.PlacesCommandHook.bookmarkLink(
      this.linkURL,
      this.linkTextStr
    ).catch(console.error);
  }

  addBookmarkForFrame() {
    let uri = this.contentData.documentURIObject;

    this.actor.getFrameTitle(this.targetIdentifier).then(title => {
      this.window.top.PlacesCommandHook.bookmarkLink(uri.spec, title).catch(
        console.error
      );
    });
  }

  savePageAs() {
    this.window.saveBrowser(this.browser);
  }

  printFrame() {
    this.window.PrintUtils.startPrintWindow(this.actor.browsingContext, {
      printFrameOnly: true,
    });
  }

  printSelection() {
    this.window.PrintUtils.startPrintWindow(this.actor.browsingContext, {
      printSelectionOnly: true,
    });
  }

  switchPageDirection() {
    this.window.gBrowser.selectedBrowser.sendMessageToActor(
      "SwitchDocumentDirection",
      {},
      "SwitchDocumentDirection",
      "roots"
    );
  }

  mediaCommand(command, data) {
    this.actor.mediaCommand(this.targetIdentifier, command, data);
  }

  copyMediaLocation() {
    lazy.clipboard.copyString(
      this.originalMediaURL,
      this.actor.manager.browsingContext.currentWindowGlobal
    );
  }

  getImageText() {
    let dialogBox = this.window.gBrowser.getTabDialogBox(this.browser);
    const imageTextResult = this.actor.getImageText(this.targetIdentifier);
    let timerId = Glean.textRecognition.apiPerformance.start();
    const { dialog } = dialogBox.open(
      "chrome://browser/content/textrecognition/textrecognition.html",
      {
        features: "resizable=no",
        modalType: Services.prompt.MODAL_TYPE_CONTENT,
      },
      imageTextResult,
      () => dialog.resizeVertically(),
      this.window.openLinkIn,
      timerId
    );
  }

  drmLearnMore(aEvent) {
    let drmInfoURL =
      Services.urlFormatter.formatURLPref("app.support.baseURL") +
      "drm-content";
    let dest = lazy.BrowserUtils.whereToOpenLink(aEvent);
    // Don't ever want this to open in the same tab as it'll unload the
    // DRM'd video, which is going to be a bad idea in most cases.
    if (dest == "current") {
      dest = "tab";
    }
    this.window.openTrustedLinkIn(drmInfoURL, dest);
  }

  createAITab() {
    lazy.AIWindow.createAITab(
      this.window,
      [this.browser.currentURI.spec],
      "tab_list"
    );
  }

  /**
   * Opens the SelectTranslationsPanel singleton instance.
   *
   * @param {Event} event - The triggering event for opening the panel.
   */
  openSelectTranslationsPanel(event) {
    const context = this.contentData.context;
    let screenX = context.screenXDevPx / this.window.devicePixelRatio;
    let screenY = context.screenYDevPx / this.window.devicePixelRatio;
    this.window.SelectTranslationsPanel.open(
      event,
      screenX,
      screenY,
      this.#getTextToTranslate(),
      this.isTextSelected,
      this.#translationsLangPairPromise
    ).catch(console.error);
  }

  /**
   * Localizes the translate-selection menuitem.
   *
   * The item will either be localized with a target language's display name
   * or localized in a generic way without a target language.
   *
   * @param {Element} translateSelectionItem
   * @returns {Promise<void>}
   */
  async localizeTranslateSelectionItem(translateSelectionItem) {
    const { sourceLanguage, targetLanguage } =
      await this.#translationsLangPairPromise;

    let displayName;

    using onExit = new DisposableStack();
    onExit.defer(() => {
      if (displayName) {
        translateSelectionItem.setAttribute("target-language", targetLanguage);
        this.document.l10n.setAttributes(
          translateSelectionItem,
          this.isTextSelected
            ? "main-context-menu-translate-selection-to-language"
            : "main-context-menu-translate-link-text-to-language",
          { language: displayName }
        );
      } else {
        // Localize the menu item without target language if it matches
        // the source language or does not exist (or an error occurred).
        translateSelectionItem.removeAttribute("target-language");
        this.document.l10n.setAttributes(
          translateSelectionItem,
          this.isTextSelected
            ? "main-context-menu-translate-selection"
            : "main-context-menu-translate-link-text"
        );
      }
    });

    if (
      !targetLanguage ||
      lazy.TranslationsUtils.langTagsMatch(sourceLanguage, targetLanguage)
    ) {
      return;
    }

    try {
      const languageDisplayNames =
        lazy.TranslationsParent.createLanguageDisplayNames();
      displayName = languageDisplayNames.of(targetLanguage);
    } catch {
      // languageDisplayNames.of threw, do nothing.
    }
  }

  /**
   * Fetches text for translation, prioritizing selected text over link text.
   *
   * @returns {string} The text to translate.
   */
  #getTextToTranslate() {
    if (this.isTextSelected) {
      // If there is an active selection, we will always offer to translate.
      return this.selectionInfo.fullText.trim();
    }

    const linkText = this.linkTextStr.trim();
    if (!linkText) {
      // There was no underlying link text, so do not offer to translate.
      return "";
    }

    if (URL.canParse(linkText)) {
      // The underlying link text is a URL, we should not offer to translate.
      return "";
    }

    // Since the underlying link text is not a URL, we should offer to translate it.
    return linkText;
  }

  turnOnHighlightMenu() {
    lazy.GenAI.turnOnSelectionMenu(this.actor.manager, {
      screenXDevPx: this.screenXDevPx,
      screenYDevPx: this.screenYDevPx,
    });
  }

  /**
   * Displays or hides the translate-selection item in the context menu.
   */
  showTranslateSelectionItem() {
    const translateSelectionItem = this.document.getElementById(
      "context-translate-selection"
    );
    const translationsEnabled = lazy.TranslationsParent.AIFeature.isEnabled;
    const selectTranslationsEnabled = Services.prefs.getBoolPref(
      "browser.translations.select.enable"
    );

    const textToTranslate = this.#getTextToTranslate();

    translateSelectionItem.hidden =
      // Only show the item if the feature is enabled.
      !(translationsEnabled && selectTranslationsEnabled) ||
      // Only show the item if Translations is supported on this hardware.
      !lazy.TranslationsParent.getIsTranslationsEngineSupported() ||
      // If there is no text to translate, we have nothing to do.
      textToTranslate.length === 0;

    if (translateSelectionItem.hidden) {
      translateSelectionItem.removeAttribute("target-language");
      return;
    }

    this.#translationsLangPairPromise =
      this.window.SelectTranslationsPanel.getLangPairPromise(textToTranslate);
    this.localizeTranslateSelectionItem(translateSelectionItem);
  }

  /**
   * Sets the l10n attributes of the translate-page menuitem.
   *
   * The item will either be localized with a target language's display name
   * or localized in a generic way without a target language.
   *
   * @param {Element} translatePageItem
   * @param {string} docLangTag - The BCP-47 language tag of the document.
   * @param {string} targetLanguage - The BCP-47 language tag to translate to.
   * @returns {{sourceLanguage: string, targetLanguage: string} | null}
   *   The language pair to translate the page with, or null if the target
   *   language matches the document's language or could not be resolved.
   */
  #localizeTranslatePageItem(translatePageItem, docLangTag, targetLanguage) {
    let displayName;

    using onExit = new DisposableStack();
    onExit.defer(() => {
      if (displayName) {
        translatePageItem.setAttribute("target-language", targetLanguage);
        this.document.l10n.setAttributes(
          translatePageItem,
          "main-context-menu-translate-page-to-language",
          { language: displayName }
        );
      } else {
        translatePageItem.removeAttribute("target-language");
        this.document.l10n.setAttributes(
          translatePageItem,
          "main-context-menu-translate-page"
        );
      }
    });

    if (lazy.TranslationsUtils.langTagsMatch(docLangTag, targetLanguage)) {
      return null;
    }

    try {
      const languageDisplayNames =
        lazy.TranslationsParent.createLanguageDisplayNames();
      displayName = languageDisplayNames.of(targetLanguage);
    } catch {
      // languageDisplayNames.of threw, do nothing.
    }

    return displayName ? { sourceLanguage: docLangTag, targetLanguage } : null;
  }

  /**
   * Resolves the language pair to translate the page with.
   *
   * @param {TranslationsParent} actor
   *        The page's Translations actor, used to identify the page's language.
   * @param {AbortSignal} signal
   *        Signals when context menu is closed to skip pending work.
   * @returns {Promise<{sourceLanguage: string, targetLanguage: string} | null>}
   *   The language pair, or null if the page's language is unsupported or the
   *   menu closed before the pair was resolved.
   */
  async #getTranslatePageLangPair(actor, signal) {
    if (
      lazy.TranslationsParent.isInAutomation() &&
      !lazy.TranslationsParent.isTranslationsEngineMocked()
    ) {
      // Unrelated automation tests do not provide translation model records.
      return { sourceLanguage: "en", targetLanguage: "en" };
    }

    const langTags = await actor.getLangTags();

    if (!langTags?.isDocLangTagSupported) {
      return null;
    }

    if (signal.aborted) {
      return null;
    }

    const targetLanguage =
      await lazy.TranslationsParent.getTopPreferredSupportedToLang();

    // The menu closed while the languages were resolving.
    if (signal.aborted) {
      return null;
    }

    return { sourceLanguage: langTags.docLangTag, targetLanguage };
  }

  /**
   * Reveals the translate-page menuitem once the page's language is
   * known to be supported, localizing it first.
   *
   * The item stays hidden if full-page translation is already active, or if
   * the menu closes before the language identification completes.
   *
   * @param {Element} translatePageItem
   * @param {AbortSignal} signal
   *        Signals when context menu is closed to abort pending reveal of menu item.
   * @returns {Promise<{sourceLanguage: string, targetLanguage: string} | null>}
   *   The language pair to translate the page with, or null if the item stays
   *   hidden, or if no target language distinct from the page's language
   *   could be resolved.
   */
  async #maybeRevealTranslatePageItem(translatePageItem, signal) {
    const actor = lazy.TranslationsParent.getTranslationsActor(this.browser);

    if (actor.languageState.requestedLanguagePair !== null) {
      return null;
    }

    const resolvedLangPair = await this.#getTranslatePageLangPair(
      actor,
      signal
    );

    if (!resolvedLangPair) {
      return null;
    }

    const langPair = this.#localizeTranslatePageItem(
      translatePageItem,
      resolvedLangPair.sourceLanguage,
      resolvedLangPair.targetLanguage
    );

    // Ensure the label is translated before revealing the item, so that it
    // never shows the label left over from a previous menu.
    await this.document.l10n.translateElements([translatePageItem]);

    // The menu closed while the label was translating, abort revealing item
    // in whichever menu opened next.
    if (signal.aborted) {
      return null;
    }

    translatePageItem.hidden = false;

    // The menu's separators were laid out while this item was still hidden,
    // which may have collapsed the separator next to it if it is the only
    // visible item in its group. Recompute them now that it is shown.
    this.showHideSeparators(translatePageItem.parentNode);

    return langPair;
  }

  /**
   * Translates the page to the target language shown in the translate-page
   * menuitem, or opens the FullPageTranslationsPanel to choose one if no
   * target language was resolved.
   *
   * @param {Event} event - The triggering event.
   * @returns {Promise<void>}
   */
  async translatePage(event) {
    const langPair = await this.#translatePageLangPairPromise;

    if (!langPair) {
      this.window.FullPageTranslationsPanel.open(event);
      return;
    }

    await lazy.TranslationsParent.getTranslationsActor(this.browser).translate(
      langPair,
      false // reportAsAutoTranslate
    );
  }

  /**
   * Hides translate-page context menu item pessimistically and displays it once
   * language identification resolves.
   */
  showTranslatePageItem() {
    const translatePageItem = this.document.getElementById(
      "context-translate-page"
    );

    translatePageItem.hidden = true;
    translatePageItem.removeAttribute("target-language");

    const isTargetingSpecificContent =
      this.onTextInput ||
      this.onLink ||
      this.isContentSelected ||
      this.onImage ||
      this.onCanvas ||
      this.onVideo ||
      this.onAudio;

    if (
      !this.inTabBrowser ||
      isTargetingSpecificContent ||
      !lazy.TranslationsParent.AIFeature.isEnabled ||
      !lazy.TranslationsParent.getIsTranslationsEngineSupported() ||
      lazy.TranslationsParent.isFullPageTranslationsRestrictedForPage(
        this.browser
      )
    ) {
      this.document.dispatchEvent(
        new this.window.CustomEvent("Translations:ContextMenuDecisionComplete")
      );
      return;
    }

    const { signal } = this.#menuHiddenController;

    this.#translatePageLangPairPromise = this.#maybeRevealTranslatePageItem(
      translatePageItem,
      signal
    );

    this.#translatePageLangPairPromise.catch(console.error).finally(() => {
      if (!signal.aborted) {
        this.document.dispatchEvent(
          new this.window.CustomEvent(
            "Translations:ContextMenuDecisionComplete"
          )
        );
      }
    });
  }

  /**
   * Displays or hides the macOS 'Look Up "<selection>"' item.
   */
  showLookUpItem() {
    if (AppConstants.platform != "macosx") {
      return;
    }
    let text = this.selectedText.trim();
    let show =
      Services.prefs.getBoolPref("browser.menu.lookUp.enabled", false) &&
      this.isTextSelected &&
      text &&
      !this.onPassword &&
      !this.onLink &&
      !this.onPlainTextLink &&
      !this.onImage &&
      !this.onCanvas &&
      !this.onVideo &&
      !this.onAudio;
    this.showItem("context-look-up", show);
    if (show) {
      this.document.l10n.setAttributes(
        this.document.getElementById("context-look-up"),
        "main-context-menu-look-up",
        { text: lazy.SelectionUtils.truncateForDisplay(text, 15) }
      );
    }
  }

  lookUpDictionary() {
    this.actor.lookUpDictionary();
  }

  // Formats the 'Search <engine> for "<selection or link text>"' context menu.
  showAndFormatSearchContextItem() {
    let selectedText = this.isTextSelected
      ? this.selectedText
      : this.linkTextStr;

    let { document } = this.window;
    let menuItem = document.getElementById("context-searchselect");
    let menuItemPrivate = document.getElementById(
      "context-searchselect-private"
    );

    let opts = {
      isContextRelevant: (this.isTextSelected || this.onLink) && !this.onImage,
      searchTerms: selectedText,
      searchUrlType: lazy.SearchUtils.URL_TYPE.SEARCH,
    };
    this.#updateSearchMenuitem({
      ...opts,
      menuitem: menuItem,
    });
    this.#updateSearchMenuitem({
      ...opts,
      menuitem: menuItemPrivate,
      isPrivateSearchMenuitem: true,
    });

    let searchSeparator = document.getElementById("context-sep-search");

    // Add a divider between "Search X for Y" and "This Frame", and between
    // "Search X for Y" and "Check Spelling", but no divider in other cases.
    searchSeparator.toggleAttribute(
      "ensureHidden",
      menuItem.hidden && this.inFrame
    );

    // If we're not showing the menu items, we can skip formatting the labels.
    if (menuItem.hidden && menuItemPrivate.hidden) {
      return;
    }

    selectedText = lazy.SelectionUtils.truncateForDisplay(selectedText, 15);

    const { gNavigatorBundle } = this.window;
    // format "Search <engine> for <selection>" string to show in menu
    let engineName = lazy.SearchService.defaultEngine.name;
    let privateEngineName = lazy.SearchService.defaultPrivateEngine.name;
    if (!menuItem.hidden) {
      const docIsPrivate = lazy.PrivateBrowsingUtils.isBrowserPrivate(
        this.browser
      );

      let menuLabel = gNavigatorBundle.getFormattedString("contextMenuSearch", [
        docIsPrivate ? privateEngineName : engineName,
        selectedText,
      ]);
      menuItem.label = menuLabel;
      menuItem.accessKey = gNavigatorBundle.getString(
        "contextMenuSearch.accesskey"
      );
    }

    if (!menuItemPrivate.hidden) {
      let otherEngine = engineName != privateEngineName;
      let accessKey = "contextMenuPrivateSearch2.accesskey";
      if (otherEngine) {
        menuItemPrivate.label = gNavigatorBundle.getFormattedString(
          "contextMenuPrivateSearchOtherEngine",
          [privateEngineName]
        );
        accessKey = "contextMenuPrivateSearchOtherEngine2.accesskey";
      } else {
        menuItemPrivate.label = gNavigatorBundle.getString(
          "contextMenuPrivateSearch"
        );
      }
      menuItemPrivate.accessKey = gNavigatorBundle.getString(accessKey);
    }
  }

  #updateSearchMenuitem({
    menuitem,
    isContextRelevant,
    searchTerms,
    searchUrlType,
    isPrivateSearchMenuitem = false,
  }) {
    if (!menuitem) {
      return;
    }
    if (!lazy.SearchService.hasSuccessfullyInitialized) {
      menuitem.hidden = true;
      return;
    }

    if (isPrivateSearchMenuitem && !lazy.PrivateBrowsingUtils.enabled) {
      menuitem.hidden = true;
      return;
    }

    let isBrowserPrivate = lazy.PrivateBrowsingUtils.isBrowserPrivate(
      this.browser
    );
    let engine =
      isBrowserPrivate || isPrivateSearchMenuitem
        ? lazy.SearchService.defaultPrivateEngine
        : lazy.SearchService.defaultEngine;

    menuitem.hidden =
      !isContextRelevant ||
      this.inAboutDevtoolsToolbox ||
      !engine?.supportsResponseType(searchUrlType) ||
      // Don't show the private search item when we're already in a private
      // browsing window.
      (isPrivateSearchMenuitem &&
        (isBrowserPrivate ||
          !Services.prefs.getBoolPref(
            "browser.search.separatePrivateDefault.featureGate"
          )));

    if (!menuitem.hidden) {
      let url = engine.getURLOfType(searchUrlType);
      if (
        url?.acceptedContentTypes &&
        (!this.contentData?.contentType ||
          !url.acceptedContentTypes.includes(this.contentData.contentType))
      ) {
        menuitem.hidden = true;
      }
    }

    if (!menuitem.hidden) {
      menuitem.engine = engine;
      menuitem.searchTerms = searchTerms;
      menuitem.principal = this.principal;
      menuitem.policyContainer = this.policyContainer;
      menuitem.usePrivate = isPrivateSearchMenuitem || isBrowserPrivate;
    }
  }

  /**
   * Shows or hides as appropriate the visual search context menu item:
   * "Search Image with {engine}".
   */
  showAndFormatVisualSearchContextItem() {
    let menuitem = this.window.document.getElementById("context-visual-search");
    this.#updateSearchMenuitem({
      menuitem,
      isContextRelevant:
        this.onImage &&
        this.imageInfo?.currentSrc &&
        // Google Lens seems not to support images encoded as data URIs on its
        // GET endpoint, so we hide the visual search item for them. If we ever
        // add support for its POST endpoint or another visual engine that does
        // support data URIs, we should revisit this.
        !this.imageInfo.currentSrc.startsWith("data:") &&
        !this.contentData.contentDisposition?.startsWith("attachment"),
      searchTerms: this.imageInfo?.currentSrc,
      searchUrlType: lazy.SearchUtils.URL_TYPE.VISUAL_SEARCH,
    });

    if (!menuitem.hidden) {
      // Record the Nimbus exposure if the menu item is shown *or would have
      // been shown* if the feature were enabled.
      lazy.NimbusFeatures.search.recordExposureEvent();

      // If the feature is not enabled, hide the menu item.
      if (
        !Services.prefs.getBoolPref("browser.search.visualSearch.featureGate")
      ) {
        menuitem.hidden = true;
        return;
      }

      let visualSearchUrl = menuitem.engine.getURLOfType(
        lazy.SearchUtils.URL_TYPE.VISUAL_SEARCH
      );
      this.window.document.l10n.setAttributes(
        menuitem,
        "main-context-menu-visual-search-2",
        {
          engine: visualSearchUrl.displayName || menuitem.engine.name,
        }
      );
      this.#setFeatureBadge(menuitem, visualSearchUrl.isNew(), BADGE_TYPE.NEW);
      lazy.BrowserSearchTelemetry.recordSapImpression(
        this.browser,
        menuitem.engine,
        "contextmenu_visual"
      );
    }
  }

  /**
   * Loads a search engine SERP based on the data that this class previously
   * attached to `event.target`, which is expected to be a context menu item.
   *
   * @param {object} options
   *   Options objects.
   * @param {Event} options.event
   *   The event on a context menu item that triggered the search.
   * @param {SearchUtils.URL_TYPE} options.searchUrlType
   *   A `SearchUtils.URL_TYPE` value indicating the type of search that should
   *   be performed. A falsey value is equivalent to
   *   `SearchUtils.URL_TYPE.SEARCH` and will perform a usual web search.
   */
  loadSearch({ event, searchUrlType = null }) {
    let { engine, searchTerms, usePrivate, principal, policyContainer } =
      event.target;
    lazy.SearchUIUtils.loadSearchFromContext({
      event,
      engine,
      policyContainer,
      searchUrlType,
      usePrivateWindow: usePrivate,
      window: this.window,
      searchText: searchTerms,
      triggeringPrincipal: principal,
    });
  }

  createContainerMenu(aEvent) {
    let createMenuOptions = {
      isContextMenu: true,
      excludeUserContextId: this.contentData.userContextId,
      containerSource: "content_context_menu",
    };
    return this.window.createUserContextMenu(aEvent, createMenuOptions);
  }

  /**
   * Sets or removes the `badge` attribute on a menuitem. If it should be set,
   * it is set to the label for `type`. If that label has already been
   * cached, the badge is set synchronously, so there won't be any visual
   * pop-in. Otherwise the string is first fetched and cached, and then the
   * badge is set asynchronously.
   *
   * This method is async but only for ease of implementation. It doesn't need
   * to be awaited unless you need to block until the badge is set.
   *
   * @param {Element} menuitem
   *   The menuitem that should be badged.
   * @param {boolean} shouldShow
   *   Whether the badge should be shown.
   * @param {"new" | "beta"} type
   *   Which badge to show; picks both the label and the style.
   */
  async #setFeatureBadge(menuitem, shouldShow, type) {
    menuitem.classList.toggle(
      "badge-new",
      shouldShow && type === BADGE_TYPE.NEW
    );

    if (!shouldShow) {
      menuitem.removeAttribute("badge");
      return;
    }

    let l10nId;
    switch (type) {
      case BADGE_TYPE.NEW:
        l10nId = "main-context-menu-new-feature-badge";
        break;
      case BADGE_TYPE.BETA:
        l10nId = "main-context-menu-beta-feature-badge";
        break;
      default:
        throw new Error(`Unknown badge type: ${type}`);
    }

    let cached = badgeL10nCache.get(l10nId);
    if (cached) {
      menuitem.setAttribute("badge", cached);
      return;
    }

    let value = await this.window.document.l10n.formatValue(l10nId);
    if (value) {
      badgeL10nCache.set(l10nId, value);
      this.#setFeatureBadge(menuitem, shouldShow, type);
    }
  }
}
