/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { getFilename } from "chrome://browser/content/screenshots/fileHelpers.mjs";
import { clampDimensionsIfNeeded } from "moz-src:///toolkit/modules/ScreenshotDimensions.sys.mjs";
import { SELECTION_MODES } from "moz-src:///browser/components/screenshots/ScreenshotsSelectionModes.sys.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const SCREENSHOTS_LAST_SCREENSHOT_METHOD_PREF =
  "screenshots.browser.component.last-screenshot-method";
const SCREENSHOTS_LAST_SAVED_METHOD_PREF =
  "screenshots.browser.component.last-saved-method";
const SCREENSHOTS_ENABLED_PREF = "screenshots.browser.component.enabled";

// Screenshots' own `reason` strings, mapped to the entry points
// mini_window.created reports.
const MINI_WINDOW_ENTRY_POINTS = {
  MiniWindowContextMenu: "content_context_menu",
  MiniWindowToolbarButton: "toolbar_button",
};

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  BrowserUtils: "resource://gre/modules/BrowserUtils.sys.mjs",
  CustomizableUI:
    "moz-src:///browser/components/customizableui/CustomizableUI.sys.mjs",
  Downloads: "resource://gre/modules/Downloads.sys.mjs",
  FileUtils: "resource://gre/modules/FileUtils.sys.mjs",
  MiniWindowManager:
    "moz-src:///browser/components/miniwindow/MiniWindowManager.sys.mjs",
  PrivateBrowsingUtils: "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
  NimbusFeatures: "resource://nimbus/ExperimentAPI.sys.mjs",
});

XPCOMUtils.defineLazyServiceGetters(lazy, {
  AlertsService: ["@mozilla.org/alerts-service;1", Ci.nsIAlertsService],
});

XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "SCREENSHOTS_LAST_SAVED_METHOD",
  SCREENSHOTS_LAST_SAVED_METHOD_PREF,
  "download"
);

XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "SCREENSHOTS_LAST_SCREENSHOT_METHOD",
  SCREENSHOTS_LAST_SCREENSHOT_METHOD_PREF,
  "visible"
);

XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "SCREENSHOTS_ENABLED",
  SCREENSHOTS_ENABLED_PREF,
  true,
  () => ScreenshotsUtils.monitorScreenshotsPref()
);

ChromeUtils.defineLazyGetter(lazy, "screenshotsLocalization", () => {
  return new Localization(["browser/screenshots.ftl"], true);
});

const AlertNotification = Components.Constructor(
  "@mozilla.org/alert-notification;1",
  "nsIAlertNotification",
  "initWithObject"
);

export const MAX_SNAPSHOT_DIMENSION = 1024;

export class ScreenshotsComponentParent extends JSWindowActorParent {
  async receiveMessage(message) {
    let region, title;
    let browser = message.target.browsingContext.topFrameElement;
    // ignore message from child actors with no associated browser element
    if (!browser) {
      return;
    }
    if (
      ScreenshotsUtils.getUIPhase(browser) == UIPhases.CLOSED &&
      !ScreenshotsUtils.browserToScreenshotsState.has(browser)
    ) {
      // We've already exited or never opened and there's no UI or state that could
      // handle this message. We additionally check for screenshot-state to ensure we
      // don't ignore an overlay message when there is no current selection - which
      // otherwise looks like the UIPhases.CLOSED state.
      return;
    }

    switch (message.name) {
      case "Screenshots:CancelScreenshot": {
        let { reason } = message.data;
        ScreenshotsUtils.cancel(browser, reason);
        break;
      }
      case "Screenshots:CopyScreenshot":
        ScreenshotsUtils.closePanel(browser);
        ({ region } = message.data);
        await ScreenshotsUtils.copyScreenshotFromRegion(region, browser);
        ScreenshotsUtils.exit(browser);
        break;
      case "Screenshots:DownloadScreenshot":
        ScreenshotsUtils.closePanel(browser);
        ({ title, region } = message.data);
        await ScreenshotsUtils.downloadScreenshotFromRegion(
          title,
          region,
          browser
        );
        ScreenshotsUtils.exit(browser);
        break;
      case "Screenshots:MiniWindowCropSelection": {
        let entryPoint = ScreenshotsUtils.miniWindowEntryPoint(browser);
        // Exit the Screenshots UI/state first, while `browser` is still in
        // its origin window.
        ScreenshotsUtils.exit(browser);
        await ScreenshotsUtils.miniWindowFromRegion(
          message.data,
          browser,
          entryPoint
        );
        break;
      }
      case "Screenshots:OverlaySelection":
        ScreenshotsUtils.setPerBrowserState(browser, {
          hasOverlaySelection: message.data.hasSelection,
          overlayState: message.data.overlayState,
        });
        break;
      case "Screenshots:ShowPanel":
        ScreenshotsUtils.openPanel(browser);
        break;
      case "Screenshots:HidePanel":
        ScreenshotsUtils.closePanel(browser);
        break;
      case "Screenshots:MoveFocusToParent":
        ScreenshotsUtils.focusPanel(browser, message.data);
        break;
    }
  }

  didDestroy() {
    // When restoring a crashed tab the browser is null
    let browser = this.browsingContext.topFrameElement;
    if (browser) {
      ScreenshotsUtils.exit(browser);
    }
  }
}

export class ScreenshotsHelperParent extends JSWindowActorParent {
  receiveMessage(message) {
    let browser = this.browsingContext.topFrameElement;
    if (ScreenshotsUtils.getUIPhase(browser) !== UIPhases.INITIAL) {
      return null;
    }

    switch (message.name) {
      case "ScreenshotsHelper:GetElementRectFromPoint": {
        let bc = message.data.bc;
        if (
          bc.isDiscarded ||
          bc.parentWindowContext !== this.manager ||
          !bc.isActive
        ) {
          console.error(
            "Tried to screenshot a browsing context that is not accessible"
          );
          return null;
        }

        return bc.currentWindowGlobal
          .getActor("ScreenshotsHelper")
          .sendQuery("ScreenshotsHelper:GetElementRectFromPoint", message.data);
      }
    }
    return null;
  }
}

export const UIPhases = {
  CLOSED: 0, // nothing showing
  INITIAL: 1, // panel and overlay showing
  OVERLAYSELECTION: 2, // something selected in the overlay
  PREVIEW: 3, // preview dialog showing
};

export var ScreenshotsUtils = {
  browserToScreenshotsState: new WeakMap(),
  tabContainerToScreenshotsCount: new WeakMap(),
  initialized: false,
  methodsUsed: {},

  /**
   * Figures out which of various states the screenshots UI is in, for the given browser.
   *
   * @param browser The selected browser
   * @returns One of the `UIPhases` constants
   */
  getUIPhase(browser) {
    let perBrowserState = this.browserToScreenshotsState.get(browser);
    if (perBrowserState?.previewDialog) {
      return UIPhases.PREVIEW;
    }
    if (perBrowserState?.hasOverlaySelection) {
      return UIPhases.OVERLAYSELECTION;
    }
    const buttonsPanel = this.panelForBrowser(browser);
    if (buttonsPanel && !buttonsPanel.hidden) {
      return UIPhases.INITIAL;
    }
    // The chooser hides itself once the user picks "Move selection", so the
    // check above can't see a session that is already up and has nothing
    // selected yet. Reporting CLOSED there would let a second toolbar click
    // re-run start()'s CLOSED branch.
    if (
      perBrowserState?.mode === SELECTION_MODES.MINI_WINDOW &&
      perBrowserState?.overlayShowing
    ) {
      return UIPhases.INITIAL;
    }
    return UIPhases.CLOSED;
  },

  resetMethodsUsed() {
    this.methodsUsed = { fullpage: 0, visible: 0 };
  },

  monitorScreenshotsPref() {
    if (lazy.SCREENSHOTS_ENABLED) {
      this.initialize();
    } else {
      this.uninitialize();
    }

    this.screenshotsEnabled = lazy.SCREENSHOTS_ENABLED;
  },

  initialize() {
    if (!this.initialized) {
      if (!lazy.SCREENSHOTS_ENABLED) {
        return;
      }
      ScreenshotsCustomizableWidget.init();
      this.resetMethodsUsed();
      Services.obs.addObserver(this, "menuitem-screenshot");
      this.initialized = true;
      if (Cu.isInAutomation) {
        Services.obs.notifyObservers(null, "screenshots-component-initialized");
      }
    }
  },

  uninitialize() {
    if (this.initialized) {
      ScreenshotsCustomizableWidget.uninit();
      Services.obs.removeObserver(this, "menuitem-screenshot");
      for (let browser of ChromeUtils.nondeterministicGetWeakMapKeys(
        this.browserToScreenshotsState
      )) {
        this.exit(browser);
      }
      this.initialized = false;
      if (Cu.isInAutomation) {
        Services.obs.notifyObservers(
          null,
          "screenshots-component-uninitialized"
        );
      }
    }
  },

  handleEvent(event) {
    switch (event.type) {
      case "keydown":
        this.handleKeyDownEvent(event);
        break;
      case "command":
        this.handleSavePageCommand(event);
        break;
      case "TabSelect":
        this.handleTabSelect(event);
        break;
      case "SwapDocShells":
        this.handleDocShellSwapEvent(event);
        break;
      case "EndSwapDocShells":
        this.handleEndDocShellSwapEvent(event);
        break;
    }
  },

  handleKeyDownEvent(event) {
    let browser =
      event.view.browsingContext.topChromeWindow.gBrowser.selectedBrowser;
    if (!browser) {
      return;
    }

    switch (event.key) {
      case "Escape":
        // The chromeEventHandler in the child actor will handle events that
        // don't match this
        if (event.target.parentElement === this.panelForBrowser(browser)) {
          this.cancel(browser, "Escape");
        }
        break;
      case "ArrowLeft":
      case "ArrowUp":
      case "ArrowRight":
      case "ArrowDown":
        this.handleArrowKeyDown(event, browser);
        break;
      case "Tab":
        this.maybeLockFocus(event);
        break;
    }
  },

  /**
   * When we swap docshells for a given screenshots browser, we need to update
   * the browserToScreenshotsState WeakMap to the correct browser. If the old
   * browser is in a state other than OVERLAYSELECTION, we will close
   * screenshots.
   *
   * @param {Event} event The SwapDocShells event
   */
  handleDocShellSwapEvent(event) {
    let oldBrowser = event.target;
    let newBrowser = event.detail;

    const currentUIPhase = this.getUIPhase(oldBrowser);
    const previousState = this.browserToScreenshotsState.get(oldBrowser) || {};

    this.browserToScreenshotsState.delete(oldBrowser);

    if (currentUIPhase === UIPhases.OVERLAYSELECTION) {
      newBrowser.addEventListener("SwapDocShells", this);
      newBrowser.addEventListener("EndSwapDocShells", this);
      oldBrowser.removeEventListener("SwapDocShells", this);

      // We only keep interaction state and remove element references which will be
      // invalid in the new document.
      this.browserToScreenshotsState.set(newBrowser, {
        hasOverlaySelection: previousState.hasOverlaySelection,
        overlayState: previousState.overlayState,
        exitOnPreviewClose: previousState.exitOnPreviewClose,
      });

      this.getActor(oldBrowser).sendAsyncMessage(
        "Screenshots:RemoveEventListeners"
      );
    } else {
      this.cancel(oldBrowser, "Navigation");
    }
  },

  /**
   * When we swap docshells for a given screenshots browser, we need to add the
   * event listeners to the new browser because we removed event listeners in
   * handleDocShellSwapEvent.
   *
   * We attach the overlay event listeners to this.docShell.chromeEventHandler
   * in ScreenshotsComponentChild.sys.mjs which is the browser when the page is
   * loaded via the parent process (about:config, about:robots, etc) and when
   * this is the case, we lose the event listeners on the original browser.
   * To fix this, we remove the event listeners on the old browser and add the
   * event listeners to the new browser when a SwapDocShells occurs.
   *
   * @param {Event} event The EndSwapDocShells event
   */
  handleEndDocShellSwapEvent(event) {
    let browser = event.target;
    this.getActor(browser).sendAsyncMessage("Screenshots:AddEventListeners");
    browser.removeEventListener("EndSwapDocShells", this);
  },

  /**
   * When we receive a TabSelect event, we will close screenshots in the
   * previous tab if the previous tab was in the initial state.
   *
   * @param {Event} event The TabSelect event
   */
  handleTabSelect(event) {
    let previousTab = event.detail.previousTab;
    if (this.getUIPhase(previousTab.linkedBrowser) === UIPhases.INITIAL) {
      this.cancel(previousTab.linkedBrowser, "Navigation");
    }
  },

  /**
   * If the overlay state is crosshairs or dragging, move the native cursor
   * respective to the arrow key pressed.
   *
   * @param {Event} event A keydown event
   * @param {Browser} browser The selected browser
   * @returns
   */
  handleArrowKeyDown(event, browser) {
    let { overlayState } = this.browserToScreenshotsState.get(browser);

    if (!["crosshairs", "dragging"].includes(overlayState)) {
      return;
    }

    let left = 0;
    let top = 0;
    let exponent = event.shiftKey ? 1 : 0;
    switch (event.key) {
      case "ArrowLeft":
        left -= 10 ** exponent;
        break;
      case "ArrowUp":
        top -= 10 ** exponent;
        break;
      case "ArrowRight":
        left += 10 ** exponent;
        break;
      case "ArrowDown":
        top += 10 ** exponent;
        break;
      default:
        return;
    }

    // Clear and move focus to browser so the child actor can capture events
    this.clearContentFocus(browser);
    Services.focus.clearFocus(browser.documentGlobal);
    Services.focus.setFocus(browser, 0);

    // Wayland doesn't support `sendNativeMouseEvent`, so the region can't be
    // moved with the keyboard there. Focus has already moved into the overlay,
    // so the rest of the keyboard UI still works.
    if (Services.appinfo.isWayland) {
      return;
    }

    let x = {};
    let y = {};
    let win = browser.documentGlobal;
    win.windowUtils.getLastOverWindowPointerLocationInCSSPixels(x, y);

    this.moveCursor(
      {
        left: (x.value + left) * win.devicePixelRatio,
        top: (y.value + top) * win.devicePixelRatio,
      },
      browser
    );
  },

  /**
   * Move the native cursor to the given position. Clamp the position to the
   * window just in case.
   *
   * @param {object} position An object containing the left and top position
   * @param {Browser} browser The selected browser
   */
  moveCursor(position, browser) {
    let { left, top } = position;
    let win = browser.documentGlobal;

    const windowLeft = win.mozInnerScreenX * win.devicePixelRatio;
    const windowTop = win.mozInnerScreenY * win.devicePixelRatio;
    const contentTop =
      (win.mozInnerScreenY + (win.innerHeight - browser.clientHeight)) *
      win.devicePixelRatio;
    const windowRight =
      (win.mozInnerScreenX + win.innerWidth) * win.devicePixelRatio;
    const windowBottom =
      (win.mozInnerScreenY + win.innerHeight) * win.devicePixelRatio;

    left += windowLeft;
    top += windowTop;

    // Clamp left and top to content dimensions
    let parsedLeft = Math.round(
      Math.min(Math.max(left, windowLeft), windowRight)
    );
    let parsedTop = Math.round(
      Math.min(Math.max(top, contentTop), windowBottom)
    );

    win.windowUtils.sendNativeMouseEvent(
      parsedLeft,
      parsedTop,
      win.windowUtils.NATIVE_MOUSE_MESSAGE_MOVE,
      0,
      0,
      win.document.documentElement
    );
  },

  observe(subj, topic, data) {
    let { gBrowser } = subj;
    this.toggle(gBrowser.selectedBrowser, data);
  },

  /**
   * Act on an entry point asking for the selection overlay in a given mode.
   * It opens the overlay, hands one the other mode opened over to this mode,
   * or closes an overlay that is already in this mode.
   *
   * @param browser The current browser.
   * @param reason [string] Optional reason string passed along when recording telemetry events
   * @param {object} [options]
   * @param {string} [options.mode] Which overlay mode to run; see SELECTION_MODES.
   */
  toggle(browser, reason = "", { mode = SELECTION_MODES.SCREENSHOTS } = {}) {
    if (
      this.getUIPhase(browser) !== UIPhases.CLOSED &&
      this.browserToScreenshotsState.get(browser)?.mode === mode
    ) {
      // toggle from already-open to closed
      this.cancel(browser, reason);
      return;
    }
    // Either nothing is showing, or the other mode's overlay is and start()
    // hands it over.
    this.start(browser, reason, { mode });
  },

  /**
   * Notify screenshots when screenshot command is used.
   *
   * @param window The current window the screenshot command was used.
   * @param type The type of screenshot taken. Used for telemetry.
   */
  notify(window, type) {
    Services.obs.notifyObservers(
      window.event.currentTarget.documentGlobal,
      "menuitem-screenshot",
      type
    );
  },

  /**
   * Creates/gets and returns a Screenshots actor.
   *
   * @param browser The current browser.
   * @returns JSWindowActor The screenshot actor.
   */
  getActor(browser) {
    let actor = browser.browsingContext.currentWindowGlobal.getActor(
      "ScreenshotsComponent"
    );
    return actor;
  },

  /**
   * Show the Screenshots UI and start the capture flow
   *
   * @param browser The current browser.
   * @param reason [string] Optional reason string passed along when recording telemetry events
   * @param {object} [options]
   * @param {string} [options.mode] Which overlay mode to run; see SELECTION_MODES.
   */
  start(browser, reason = "", { mode = SELECTION_MODES.SCREENSHOTS } = {}) {
    const previousMode = this.browserToScreenshotsState.get(browser)?.mode;
    this.setPerBrowserState(browser, { mode, reason });
    const uiPhase = this.getUIPhase(browser);
    switch (uiPhase) {
      case UIPhases.CLOSED: {
        this.captureFocusedElement(browser, "previousFocusRef");
        this.showPanelAndOverlay(browser, reason);
        browser.addEventListener("SwapDocShells", this);
        let gBrowser = browser.getTabBrowser();
        let count =
          this.tabContainerToScreenshotsCount.get(gBrowser.tabContainer) ?? 0;
        if (!count) {
          gBrowser.tabContainer.addEventListener("TabSelect", this);
          browser.ownerDocument.addEventListener("keydown", this);
          this.addSavePageListener(browser.ownerDocument);
        }
        this.tabContainerToScreenshotsCount.set(
          gBrowser.tabContainer,
          count + 1
        );
        break;
      }
      case UIPhases.INITIAL:
      case UIPhases.OVERLAYSELECTION:
        // The panel & overlay are already open, so the only thing left to do is
        // hand them over when another entry point asks for its own mode.
        if (previousMode && previousMode !== mode) {
          this.switchMode(browser, reason);
        }
        break;
      case UIPhases.PREVIEW: {
        this.closeDialogBox(browser);
        this.showPanelAndOverlay(browser, reason);
        break;
      }
    }
  },

  /**
   * Hand a showing overlay over to a different selection mode, as though this
   * mode had opened it. The child rebuilds the overlay for the new mode, so any
   * selection the user had made goes with it and they start again from
   * crosshairs.
   *
   * @param browser The current browser.
   * @param reason [string] Optional reason string passed along when recording telemetry events
   */
  switchMode(browser, reason = "") {
    this.closePanel(browser);
    this.setPerBrowserState(browser, { hasOverlaySelection: false });
    this.showPanelAndOverlay(browser, reason);
  },

  /**
   * Exit the Screenshots UI for the given browser
   * Closes any of open UI elements (preview dialog, panel, overlay) and cleans up internal state.
   *
   * @param browser The current browser.
   */
  exit(browser) {
    this.captureFocusedElement(browser, "currentFocusRef");
    this.closeDialogBox(browser);
    this.closePanel(browser);
    this.closeOverlay(browser);
    this.resetMethodsUsed();

    const gBrowser = browser.getTabBrowser();
    // Only attempt to restore focus if we're exiting to the same browser.
    if (gBrowser.selectedBrowser == browser) {
      this.attemptToRestoreFocus(browser);
    }

    this.revokeBlobURL(browser);

    browser.removeEventListener("SwapDocShells", this);
    if (this.browserToScreenshotsState.has(browser)) {
      let count =
        this.tabContainerToScreenshotsCount.get(gBrowser.tabContainer) ?? 0;
      if (count > 0) {
        count -= 1;
        this.tabContainerToScreenshotsCount.set(gBrowser.tabContainer, count);
        if (!count) {
          gBrowser.tabContainer.removeEventListener("TabSelect", this);
          browser.ownerDocument.removeEventListener("keydown", this);
          this.removeSavePageListener(browser.ownerDocument);
        }
      }
    }

    this.browserToScreenshotsState.delete(browser);
    if (Cu.isInAutomation) {
      Services.obs.notifyObservers(null, "screenshots-exit");
    }
  },

  /**
   * Cancel/abort the screenshots operation for the given browser
   *
   * @param browser The current browser.
   */
  cancel(browser, reason) {
    if (
      this.browserToScreenshotsState.get(browser)?.mode !==
      SELECTION_MODES.MINI_WINDOW
    ) {
      this.recordTelemetryEvent("canceled" + reason);
    }
    this.exit(browser);
  },

  /**
   * Update internal UI state associated with the given browser
   *
   * @param browser The current browser.
   * @param nameValues {object} An object with one or more named property values
   */
  setPerBrowserState(browser, nameValues = {}) {
    if (!this.browserToScreenshotsState.has(browser)) {
      this.browserToScreenshotsState.set(browser, {});
    }
    let perBrowserState = this.browserToScreenshotsState.get(browser);
    Object.assign(perBrowserState, nameValues);
  },

  /**
   * Return the selected browser if accel+S should download its screenshot
   * selection, or null otherwise.
   */
  findShortcutTargetBrowser(chromeWindow) {
    let selected = chromeWindow.gBrowser.selectedBrowser;
    if (this.getUIPhase(selected) === UIPhases.OVERLAYSELECTION) {
      return selected;
    }
    return null;
  },

  /**
   * Claim accel+S while a region is selected, so it downloads the screenshot
   * rather than saving the page. Stopping propagation keeps the event from
   * reaching the mainCommandSet listener in browser-sets.js. Copy is claimed by
   * ScreenshotsCopyController in the content process instead, because accel+C
   * goes through the controller chain rather than a chrome command.
   *
   * @param {Event} event The command event from the Browser:SavePage command
   */
  handleSavePageCommand(event) {
    let browser = this.findShortcutTargetBrowser(
      event.currentTarget.documentGlobal
    );
    if (!browser) {
      // Saving the page is disabled by policy, see addSavePageListener.
      if (!Services.policies.isAllowed("filepickers")) {
        event.stopPropagation();
      }
      return;
    }
    event.stopPropagation();
    this.getActor(browser).sendAsyncMessage("Screenshots:DownloadFromShortcut");
  },

  /**
   * Listen for the Browser:SavePage command so accel+S can download the
   * selected region. When the AllowFileSelectionDialogs policy disables the
   * command, its key never fires, so enable it while screenshots is open and
   * swallow any command that isn't a screenshot download.
   *
   * @param {Document} doc The chrome document holding the command
   */
  addSavePageListener(doc) {
    let command = doc.getElementById("Browser:SavePage");
    command.addEventListener("command", this);
    if (!Services.policies.isAllowed("filepickers")) {
      command.removeAttribute("disabled");
    }
  },

  /**
   * @param {Document} doc The chrome document holding the command
   */
  removeSavePageListener(doc) {
    let command = doc.getElementById("Browser:SavePage");
    command.removeEventListener("command", this);
    if (!Services.policies.isAllowed("filepickers")) {
      command.setAttribute("disabled", "true");
    }
  },

  maybeLockFocus(event) {
    let browser = event.view.gBrowser.selectedBrowser;

    if (!Services.focus.focusedElement) {
      event.preventDefault();
      this.focusPanel(browser);
      return;
    }

    let target = event.explicitOriginalTarget;

    if (!target.closest("moz-button-group, .mini-window-chooser")) {
      return;
    }

    let isElementFirst = !!target.nextElementSibling;

    if (isElementFirst && event.shiftKey) {
      event.preventDefault();
      this.moveFocusToContent(browser, "backward");
    } else if (!isElementFirst && !event.shiftKey) {
      event.preventDefault();
      this.moveFocusToContent(browser);
    }
  },

  focusPanel(browser, { direction } = {}) {
    let buttonsPanel = this.panelForBrowser(browser);
    if (direction) {
      buttonsPanel
        .querySelector("screenshots-buttons")
        .focusButton(direction === "forward" ? "first" : "last");
    } else {
      buttonsPanel
        .querySelector("screenshots-buttons")
        .focusButton(lazy.SCREENSHOTS_LAST_SCREENSHOT_METHOD);
    }
  },

  moveFocusToContent(browser, direction = "forward") {
    this.getActor(browser).sendAsyncMessage(
      "Screenshots:MoveFocusToContent",
      direction
    );
  },

  clearContentFocus(browser) {
    this.getActor(browser).sendAsyncMessage("Screenshots:ClearFocus");
  },

  /**
   * Attempt to place focus on the element that had focus before screenshots UI was shown
   *
   * @param browser The current browser.
   */
  attemptToRestoreFocus(browser) {
    const document = browser.ownerDocument;
    const window = browser.documentGlobal;

    const doFocus = () => {
      // Move focus it back to where it was previously.
      prevFocus.setAttribute("refocused-by-panel", true);
      try {
        let fm = Services.focus;
        fm.setFocus(prevFocus, fm.FLAG_NOSCROLL);
      } catch (e) {
        prevFocus.focus();
      }
      prevFocus.removeAttribute("refocused-by-panel");
      let focusedElement;
      try {
        focusedElement = document.commandDispatcher.focusedElement;
        if (!focusedElement) {
          focusedElement = document.activeElement;
        }
      } catch (ex) {
        focusedElement = document.activeElement;
      }
    };

    let perBrowserState = this.browserToScreenshotsState.get(browser) || {};
    let prevFocus = perBrowserState.previousFocusRef?.get();
    let currentFocus = perBrowserState.currentFocusRef?.get();
    delete perBrowserState.currentFocusRef;

    // Avoid changing focus if focus changed during exit - perhaps exit was caused
    // by a user action which resulted in focus moving
    let nowFocus;
    try {
      nowFocus = document.commandDispatcher.focusedElement;
    } catch (e) {
      nowFocus = document.activeElement;
    }
    if (nowFocus && nowFocus != currentFocus) {
      return;
    }

    let dialog = this.getDialog(browser);
    let panel = this.panelForBrowser(browser);

    if (prevFocus) {
      // Try to restore focus
      try {
        if (document.commandDispatcher.focusedWindow != window) {
          // Focus has already been set to a different window
          return;
        }
      } catch (ex) {}

      if (!currentFocus) {
        doFocus();
        return;
      }
      while (currentFocus) {
        if (
          (dialog && currentFocus == dialog) ||
          (panel && currentFocus == panel) ||
          currentFocus == browser
        ) {
          doFocus();
          return;
        }
        currentFocus = currentFocus.parentNode;
        if (
          currentFocus &&
          currentFocus.nodeType == currentFocus.DOCUMENT_FRAGMENT_NODE &&
          currentFocus.host
        ) {
          // focus was in a shadowRoot, we'll try the host",
          currentFocus = currentFocus.host;
        }
      }
      doFocus();
    }
  },

  /**
   * Set a flag so we don't try to exit when preview dialog next closes.
   *
   * @param browser The current browser.
   * @param reason [string] Optional reason string passed along when recording telemetry events
   */
  scheduleRetry(browser, reason) {
    let perBrowserState = this.browserToScreenshotsState.get(browser);
    if (!perBrowserState?.closedPromise) {
      console.warn(
        "Expected perBrowserState with a closedPromise for the preview dialog"
      );
      return;
    }
    this.setPerBrowserState(browser, { exitOnPreviewClose: false });
    perBrowserState?.closedPromise.then(() => {
      this.start(browser, reason);
    });
  },

  /**
   * Open the tab dialog for preview
   *
   * @param browser The current browser
   */
  async openPreviewDialog(browser) {
    let dialogBox = browser.documentGlobal.gBrowser.getTabDialogBox(browser);
    let { dialog, closedPromise } = await dialogBox.open(
      `chrome://browser/content/screenshots/screenshots-preview.xhtml?browsingContextId=${browser.browsingContext.id}`,
      {
        features: "resizable=no",
        sizeTo: "available",
        allowDuplicateDialogs: false,
      },
      browser
    );

    this.setPerBrowserState(browser, {
      previewDialog: dialog,
      exitOnPreviewClose: true,
      closedPromise: closedPromise.finally(() => {
        this.onDialogClose(browser);
      }),
    });
    return dialog;
  },

  /**
   * Take a weak-reference to whatever element currently has focus and associate it with
   * the UI state for this browser.
   *
   * @param browser The current browser.
   * @param {string} stateRefName The property name for this element reference.
   */
  captureFocusedElement(browser, stateRefName) {
    let document = browser.ownerDocument;
    let focusedElement;
    try {
      focusedElement = document.commandDispatcher.focusedElement;
      if (!focusedElement) {
        focusedElement = document.activeElement;
      }
    } catch (ex) {
      focusedElement = document.activeElement;
    }
    this.setPerBrowserState(browser, {
      [stateRefName]: Cu.getWeakReference(focusedElement),
    });
  },

  /**
   * Returns the buttons panel for the given browser if the panel exists.
   * Otherwise creates the buttons panel and returns the buttons panel.
   *
   * @param browser The current browser
   * @returns The buttons panel
   */
  panelForBrowser(browser) {
    let perBrowserState = this.browserToScreenshotsState.get(browser);
    // We store the buttons panel element as a weakref to allow it to get destroyed along
    // with the <browser> if the tab closes
    return perBrowserState?.buttonsPanel
      ? perBrowserState.buttonsPanel.get()
      : null;
  },

  createPanel(browser, containerElem) {
    const doc = browser.ownerDocument;
    const template = doc.getElementById("screenshotsPagePanelTemplate");
    const fragmentClone = doc.importNode(template.content, true);

    return containerElem.appendChild(fragmentClone.firstElementChild);
  },

  /**
   * Open the buttons panel.
   *
   * @param browser The current browser
   */
  openPanel(browser) {
    let buttonsPanel = this.panelForBrowser(browser);
    if (buttonsPanel && !buttonsPanel.hidden) {
      return null;
    }
    const { gBrowser } = browser.documentGlobal;
    const browserWrapper = gBrowser.getPanel(browser);
    // The element may exist but be associated with a different browser
    if (!buttonsPanel) {
      buttonsPanel = gBrowser.tabpanels.querySelector(".screenshotsPagePanel");
    }
    if (!buttonsPanel) {
      buttonsPanel = this.createPanel(browser, browserWrapper);
    }
    if (buttonsPanel.parentElement !== browserWrapper) {
      browserWrapper.appendChild(buttonsPanel);
    }
    this.setPerBrowserState(browser, {
      buttonsPanel: Cu.getWeakReference(buttonsPanel),
    });

    // The panel is reused across modes, so say which markup it should render.
    buttonsPanel
      .querySelector("screenshots-buttons")
      ?.setAttribute(
        "mode",
        this.browserToScreenshotsState.get(browser)?.mode ===
          SELECTION_MODES.MINI_WINDOW
          ? SELECTION_MODES.MINI_WINDOW
          : SELECTION_MODES.SCREENSHOTS
      );

    buttonsPanel.hidden = false;

    const tab = gBrowser.getTabForBrowser(browser);
    if (tab?.splitview) {
      for (const siblingTab of tab.splitview.tabs) {
        if (
          siblingTab !== tab &&
          this.getUIPhase(siblingTab.linkedBrowser) === UIPhases.INITIAL
        ) {
          this.cancel(siblingTab.linkedBrowser, "Navigation");
        }
      }
    }

    return new Promise(resolve => {
      browser.documentGlobal.requestAnimationFrame(() => {
        buttonsPanel
          .querySelector("screenshots-buttons")
          .focusButton(lazy.SCREENSHOTS_LAST_SCREENSHOT_METHOD);
        resolve();
      });
    });
  },

  /**
   * Close the panel
   *
   * @param browser The current browser
   */
  closePanel(browser) {
    let buttonsPanel = this.panelForBrowser(browser);
    if (!buttonsPanel) {
      return;
    }
    buttonsPanel.hidden = true;
  },

  /**
   * If the buttons panel exists and is open we will hide both the panel
   * and the overlay. If the overlay is showing, we will hide the overlay.
   * Otherwise create or display the buttons.
   *
   * @param browser The current browser.
   */
  showPanelAndOverlay(browser, data) {
    let actor = this.getActor(browser);
    let mode =
      this.browserToScreenshotsState.get(browser)?.mode ||
      SELECTION_MODES.SCREENSHOTS;
    actor.sendAsyncMessage("Screenshots:ShowOverlay", { mode });
    this.setPerBrowserState(browser, { overlayShowing: true });
    if (mode !== SELECTION_MODES.MINI_WINDOW) {
      this.recordTelemetryEvent("started" + data);
    }
    return this.openPanel(browser);
  },

  /**
   * Close the overlay UI, and clear out internal state if there was an overlay selection
   * The overlay lives in the child document; so although closing is actually async, we assume success.
   *
   * @param browser The current browser.
   */
  closeOverlay(browser, options = {}) {
    // If the actor has been unregistered (e.g. if the component enabled pref is flipped false)
    // its possible getActor will throw an exception. That's ok.
    let actor;
    try {
      actor = this.getActor(browser);
    } catch (ex) {}
    actor?.sendAsyncMessage("Screenshots:HideOverlay", options);

    if (this.browserToScreenshotsState.has(browser)) {
      this.setPerBrowserState(browser, {
        hasOverlaySelection: false,
        overlayShowing: false,
      });
    }
  },

  /**
   * Gets the screenshots dialog box
   *
   * @param browser The selected browser
   * @returns Screenshots dialog box if it exists otherwise null
   */
  getDialog(browser) {
    let currTabDialogBox = browser.tabDialogBox;
    let browserContextId = browser.browsingContext.id;
    if (currTabDialogBox) {
      let manager = currTabDialogBox.getTabDialogManager();
      let dialogs = manager.hasDialogs && manager.dialogs;
      if (dialogs.length) {
        for (let dialog of dialogs) {
          if (
            dialog._openedURL.endsWith(
              `browsingContextId=${browserContextId}`
            ) &&
            dialog._openedURL.includes("screenshots-preview.xhtml")
          ) {
            return dialog;
          }
        }
      }
    }
    return null;
  },

  /**
   * Closes the dialog box it it exists
   *
   * @param browser The selected browser
   */
  closeDialogBox(browser) {
    let perBrowserState = this.browserToScreenshotsState.get(browser);
    if (perBrowserState?.previewDialog) {
      perBrowserState.previewDialog.close();
      return true;
    }
    return false;
  },

  /**
   * Callback fired when the preview dialog window closes
   * Will exit the screenshots UI if the `exitOnPreviewClose` flag is set for this browser
   *
   * @param browser The associated browser
   */
  onDialogClose(browser) {
    let perBrowserState = this.browserToScreenshotsState.get(browser);
    if (!perBrowserState) {
      return;
    }
    delete perBrowserState.previewDialog;
    if (perBrowserState?.exitOnPreviewClose) {
      this.exit(browser);
    }
  },

  /**
   * Gets the screenshots button if it is visible, otherwise it will get the
   * element that the screenshots button is nested under. If the screenshots
   * button doesn't exist then we will default to the navigator toolbox.
   *
   * @param browser The selected browser
   * @returns The anchor element for the ConfirmationHint
   */
  getWidgetAnchor(browser) {
    let window = browser.documentGlobal;
    let widgetGroup = window.CustomizableUI.getWidget("screenshot-button");
    let widget = widgetGroup?.forWindow(window);
    let anchor = widget?.anchor;

    // Check if the anchor exists and is visible
    if (
      !anchor ||
      !anchor.isConnected ||
      !window.isElementVisible(anchor.parentNode)
    ) {
      // Use the hamburger button if the screenshots button isn't available
      anchor = browser.ownerDocument.getElementById("PanelUI-menu-button");
    }
    return anchor;
  },

  /**
   * Indicate that the screenshot has been copied via ConfirmationHint.
   *
   * @param browser The selected browser
   */
  showCopiedConfirmationHint(browser) {
    let anchor = this.getWidgetAnchor(browser);

    browser.documentGlobal.ConfirmationHint.show(
      anchor,
      "confirmation-hint-screenshot-copied"
    );
  },

  /**
   * Gets the full page bounds from the screenshots child actor.
   *
   * @param browser The current browser.
   * @returns { object }
   *    Contains the full page bounds from the screenshots child actor.
   */
  fetchFullPageBounds(browser) {
    let actor = this.getActor(browser);
    return actor.sendQuery("Screenshots:getFullPageBounds");
  },

  /**
   * Gets the visible bounds from the screenshots child actor.
   *
   * @param browser The current browser.
   * @returns { object }
   *    Contains the visible bounds from the screenshots child actor.
   */
  fetchVisibleBounds(browser) {
    let actor = this.getActor(browser);
    return actor.sendQuery("Screenshots:getVisibleBounds");
  },

  showAlertMessage(title, message) {
    lazy.AlertsService.showAlert(
      new AlertNotification({ title, text: message })
    );
  },

  /**
   * Revoke the object url of the current browsers screenshot.
   *
   * @param {browser} browser The current browser
   */
  revokeBlobURL(browser) {
    let browserState = this.browserToScreenshotsState.get(browser);
    if (browserState?.blobURL) {
      URL.revokeObjectURL(browserState.blobURL);
    }
  },

  /**
   * Set the blob url on the browser state so we can revoke on exit.
   *
   * @param {browser} browser The current browser
   * @param {string} blobURL The object url for the screenshot
   */
  setBlobURL(browser, blobURL) {
    // We shouldn't already have a blob URL on the browser
    // but let's revoke just in case.
    this.revokeBlobURL(browser);

    this.setPerBrowserState(browser, { blobURL });
  },

  /**
   * The max dimension of any side of a canvas is 32767 and the max canvas area is
   * 124925329. If the width or height is greater or equal to 32766 we will crop the
   * screenshot to the max width. If the area is still too large for the canvas
   * we will adjust the height so we can successfully capture the screenshot.
   *
   * @param {object} rect The dimensions of the screenshot. The rect will be
   * modified in place
   */
  cropScreenshotRectIfNeeded(rect) {
    const width = rect.width * rect.devicePixelRatio;
    const height = rect.height * rect.devicePixelRatio;

    const result = clampDimensionsIfNeeded(width, height);

    rect.width = Math.floor(result.width / rect.devicePixelRatio);
    rect.height = Math.floor(result.height / rect.devicePixelRatio);
    rect.right = rect.left + rect.width;
    rect.bottom = rect.top + rect.height;

    if (result.cropped) {
      let [errorTitle, errorMessage] =
        lazy.screenshotsLocalization.formatMessagesSync([
          { id: "screenshots-too-large-error-title" },
          { id: "screenshots-too-large-error-details" },
        ]);
      this.showAlertMessage(errorTitle.value, errorMessage.value);
      this.recordTelemetryEvent("failedScreenshotTooLarge");
    }
  },

  /**
   * Take the screenshot, then open and add the screenshot-ui element to the
   * dialog box.
   *
   * @param browser The current browser.
   * @param type The type of screenshot taken.
   */
  async takeScreenshot(browser, type) {
    this.closePanel(browser);
    this.closeOverlay(browser, {
      doNotResetMethods: true,
      highlightRegions: true,
    });

    Services.focus.setFocus(browser, 0);

    let rect;
    let lastUsedMethod;
    if (type === "FullPage") {
      rect = await this.fetchFullPageBounds(browser);
      lastUsedMethod = "fullpage";
    } else {
      rect = await this.fetchVisibleBounds(browser);
      lastUsedMethod = "visible";
    }

    let canvas = await this.createCanvas(rect, browser);
    let blob = await canvas.convertToBlob();

    let dialog = await this.openPreviewDialog(browser);
    await dialog._dialogReady;
    let screenshotsPreviewEl = dialog._frame.contentDocument.querySelector(
      "screenshots-preview"
    );

    let blobURL = URL.createObjectURL(blob);
    this.setBlobURL(browser, blobURL);
    screenshotsPreviewEl.previewImg.src = blobURL;

    screenshotsPreviewEl.focusButton(lazy.SCREENSHOTS_LAST_SAVED_METHOD);

    Services.prefs.setStringPref(
      SCREENSHOTS_LAST_SCREENSHOT_METHOD_PREF,
      lastUsedMethod
    );
    this.methodsUsed[lastUsedMethod] += 1;
    this.recordTelemetryEvent("selected" + type);

    if (Cu.isInAutomation) {
      Services.obs.notifyObservers(null, "screenshots-preview-ready");
    }
  },

  /**
   * Creates a canvas and draws a snapshot of the screenshot on the canvas
   *
   * @param region The bounds of screenshots
   * @param browser The current browser
   * @returns The canvas
   */
  async createCanvas(region, browser) {
    region.left = Math.round(region.left);
    region.right = Math.round(region.right);
    region.top = Math.round(region.top);
    region.bottom = Math.round(region.bottom);
    region.width = Math.round(region.right - region.left);
    region.height = Math.round(region.bottom - region.top);

    this.cropScreenshotRectIfNeeded(region);

    let { devicePixelRatio } = region;

    let browsingContext = BrowsingContext.get(browser.browsingContext.id);

    let canvas = new OffscreenCanvas(
      region.width * devicePixelRatio,
      region.height * devicePixelRatio
    );
    let context = canvas.getContext("2d");

    // Fill with the same background color used by drawSnapshot so that any
    // device pixel rows the renderer doesn't cover (due to rounding) get
    // the expected background instead of remaining transparent.
    context.fillStyle = "rgb(255,255,255)";
    context.fillRect(0, 0, canvas.width, canvas.height);

    const snapshotSize = Math.floor(MAX_SNAPSHOT_DIMENSION * devicePixelRatio);

    for (
      let startLeft = region.left;
      startLeft < region.right;
      startLeft += MAX_SNAPSHOT_DIMENSION
    ) {
      for (
        let startTop = region.top;
        startTop < region.bottom;
        startTop += MAX_SNAPSHOT_DIMENSION
      ) {
        let height =
          startTop + MAX_SNAPSHOT_DIMENSION > region.bottom
            ? region.bottom - startTop
            : MAX_SNAPSHOT_DIMENSION;
        let width =
          startLeft + MAX_SNAPSHOT_DIMENSION > region.right
            ? region.right - startLeft
            : MAX_SNAPSHOT_DIMENSION;
        let rect = new DOMRect(startLeft, startTop, width, height);

        let snapshot = await browsingContext.currentWindowGlobal.drawSnapshot(
          rect,
          devicePixelRatio,
          "rgb(255,255,255)"
        );

        // The `left` and `top` need to be a multiple of the `snapshotSize` to
        // prevent gaps/lines from appearing in the screenshot.
        // If devicePixelRatio is 0.3, snapshotSize would be 307 after flooring
        // from 307.2. Therefore every fifth snapshot would have a start of
        // 307.2 * 5 or 1536 which is not a multiple of 307 and would cause a
        // gap/line in the snapshot.
        let left = Math.floor((startLeft - region.left) * devicePixelRatio);
        let top = Math.floor((startTop - region.top) * devicePixelRatio);
        context.drawImage(
          snapshot,
          left - (left % snapshotSize),
          top - (top % snapshotSize),
          Math.floor(width * devicePixelRatio),
          Math.floor(height * devicePixelRatio)
        );

        snapshot.close();
      }
    }

    return canvas;
  },

  /**
   * Copy the screenshot
   *
   * @param region The bounds of the screenshots
   * @param browser The current browser
   */
  async copyScreenshotFromRegion(region, browser) {
    let canvas = await this.createCanvas(region, browser);
    let blob = await canvas.convertToBlob();

    await this.copyScreenshot(blob, browser, "OverlayCopy");
  },

  async copyScreenshotFromBlobURL(blobURL, browser, eventName) {
    let blob = await fetch(blobURL).then(r => r.blob());
    await this.copyScreenshot(blob, browser, eventName);
  },

  /**
   * Copy the image to the clipboard
   * This is called from the preview dialog
   *
   * @param blob The image data
   * @param browser The current browser
   * @param eventName For telemetry
   */
  async copyScreenshot(blob, browser, eventName) {
    // Guard against missing image data.
    if (!blob) {
      return;
    }

    let buffer = await blob.arrayBuffer();
    lazy.BrowserUtils.copyImageToClipboard(buffer);

    this.showCopiedConfirmationHint(browser);

    let extra = await this.getActor(browser).sendQuery(
      "Screenshots:GetMethodsUsed"
    );
    this.recordTelemetryEvent("copy" + eventName, {
      ...extra,
      ...this.methodsUsed,
    });
    this.resetMethodsUsed();

    Services.prefs.setStringPref(SCREENSHOTS_LAST_SAVED_METHOD_PREF, "copy");
  },

  /**
   * Download the screenshot
   *
   * @param title The title of the current page
   * @param region The bounds of the screenshot
   * @param browser The current browser
   */
  async downloadScreenshotFromRegion(title, region, browser) {
    let canvas = await this.createCanvas(region, browser);
    let blob = await canvas.convertToBlob();
    let blobURL = URL.createObjectURL(blob);
    this.setBlobURL(browser, blobURL);

    await this.downloadScreenshot(title, blobURL, browser, "OverlayDownload");
  },

  /**
   * Which entry point started this Screenshots session, in the vocabulary
   * mini_window.created reports. Only valid before exit().
   *
   * @param browser The current browser.
   * @returns {string}
   */
  miniWindowEntryPoint(browser) {
    let { reason } = this.browserToScreenshotsState.get(browser) ?? {};
    return MINI_WINDOW_ENTRY_POINTS[reason] ?? "unknown";
  },

  /**
   * Move the whole tab into a mini window and dismiss the Screenshots UI.
   *
   * @param browser The current browser.
   */
  async miniWindowFullTab(browser) {
    let entryPoint = this.miniWindowEntryPoint(browser);
    let tab = browser.getTabBrowser()?.getTabForBrowser(browser);
    this.exit(browser);
    if (tab) {
      await lazy.MiniWindowManager.popTab(tab, entryPoint);
    }
  },

  /**
   * Convert a Screenshots overlay region selection into a Mini Window cropInfo object
   * and pop it into an always-on-top window.
   *
   * @param {object} data
   * @param {object} data.region Page-absolute {left, top, width, height} (or
   *   {left, top, right, bottom}) selection dimensions.
   * @param {number} [data.viewportWidth] Content viewport width.
   * @param {number} [data.viewportHeight] Content viewport height.
   * @param {number} [data.innerWidth] Content window innerWidth, scrollbar included.
   * @param {number} [data.innerHeight] Content window innerHeight, scrollbar included.
   * @param browser The current browser.
   * @param {string} [entryPoint] What the user acted on; see metrics.yaml.
   */
  async miniWindowFromRegion(data, browser, entryPoint = "unknown") {
    if (!Services.prefs.getBoolPref("browser.mini-window.enabled", false)) {
      return;
    }

    let tab = browser.getTabBrowser()?.getTabForBrowser(browser);
    if (!tab) {
      return;
    }

    let { region, viewportWidth, viewportHeight, innerWidth, innerHeight } =
      data;
    let width = region.width ?? region.right - region.left;
    let height = region.height ?? region.bottom - region.top;

    let cropInfo = {
      left: region.left,
      top: region.top,
      width,
      height,
      viewportWidth: viewportWidth ?? browser.clientWidth,
      viewportHeight: viewportHeight ?? browser.clientHeight,
      innerWidth,
      innerHeight,
      fullZoom: browser.fullZoom,
    };

    await lazy.MiniWindowManager.popRegion(tab, cropInfo, entryPoint);
  },

  /**
   * Download the screenshot
   * This is called from the preview dialog
   *
   * @param title The title of the current page or null and getFilename will get the title
   * @param blobURL The image data
   * @param browser The current browser
   * @param eventName For telemetry
   * @returns true if the download succeeds, otherwise false
   */
  async downloadScreenshot(title, blobURL, browser, eventName) {
    // Guard against missing image data.
    if (!blobURL) {
      return false;
    }

    let { filename, accepted } = await getFilename(title, browser);
    if (!accepted) {
      return false;
    }

    const targetFile = new lazy.FileUtils.File(filename);

    // Create download and track its progress.
    let isPrivate = lazy.PrivateBrowsingUtils.isBrowserPrivate(browser);
    try {
      const download = await lazy.Downloads.createDownload({
        source: { url: blobURL, isPrivate },
        target: targetFile,
      });
      const list = await lazy.Downloads.getList(
        isPrivate ? lazy.Downloads.PRIVATE : lazy.Downloads.PUBLIC
      );
      // add the download to the download list in the Downloads list in the Browser UI
      list.add(download);

      // Await successful completion of the save via the download manager
      await download.start();
    } catch (ex) {
      console.error(
        `Failed to create download using filename: ${filename} (length: ${
          new Blob([filename]).size
        })`
      );

      return false;
    }

    let extra = await this.getActor(browser).sendQuery(
      "Screenshots:GetMethodsUsed"
    );
    this.recordTelemetryEvent("download" + eventName, {
      ...extra,
      ...this.methodsUsed,
    });
    this.resetMethodsUsed();

    Services.prefs.setStringPref(
      SCREENSHOTS_LAST_SAVED_METHOD_PREF,
      "download"
    );

    return true;
  },

  recordTelemetryEvent(name, args) {
    Glean.screenshots[name].record(args);
  },
};

export const ScreenshotsCustomizableWidget = {
  init() {
    // In testing, we might call init more than once
    const widgetId = "screenshot-button";
    lazy.CustomizableUI.createWidget({
      id: widgetId,
      shortcutId: "key_screenshot",
      l10nId: "screenshot-toolbar-button",
      l10nIdWithoutShortcut: "screenshot-toolbar-button-without-shortcut",
      onCommand(aEvent) {
        Services.obs.notifyObservers(
          aEvent.currentTarget.documentGlobal,
          "menuitem-screenshot",
          "ToolbarButton"
        );
      },
    });
    const maybePlaceToolbarButton = () => {
      // If Nimbus tells us the widget should be placed and visible by default, first check we
      // didn't already handle this
      const buttonPlacedByNimbus = Services.prefs.getBoolPref(
        "screenshots.browser.component.buttonOnToolbarByDefault.handled",
        false
      );
      if (
        !buttonPlacedByNimbus &&
        !lazy.CustomizableUI.getPlacementOfWidget(widgetId)?.area &&
        lazy.NimbusFeatures.screenshots.getVariable("buttonOnToolbarByDefault")
      ) {
        // We'll place the button after the urlbar if its in the nav-bar
        let buttonPosition = 0;
        const AREA_NAVBAR = lazy.CustomizableUI.AREA_NAVBAR;
        const urlbarPlacement =
          lazy.CustomizableUI.getPlacementOfWidget("urlbar-container");
        if (urlbarPlacement?.area == AREA_NAVBAR) {
          buttonPosition = urlbarPlacement.position + 1;
          const widgetIds = lazy.CustomizableUI.getWidgetIdsInArea(AREA_NAVBAR);
          // we want to go after the spring widget when there's one directly after the urlbar
          if (widgetIds[buttonPosition].includes("special-spring")) {
            buttonPosition++;
          }
        }
        lazy.CustomizableUI.addWidgetToArea(
          widgetId,
          AREA_NAVBAR,
          buttonPosition
        );
        Services.prefs.setBoolPref(
          "screenshots.browser.component.buttonOnToolbarByDefault.handled",
          true
        );
      }
    };
    // Check now and handle future Nimbus updates
    maybePlaceToolbarButton();

    lazy.NimbusFeatures.screenshots.onUpdate(() => {
      const enrollment =
        lazy.NimbusFeatures.screenshots.getEnrollmentMetadata();
      if (!enrollment) {
        return;
      }
      maybePlaceToolbarButton();
    });
  },

  uninit() {
    lazy.CustomizableUI.destroyWidget("screenshot-button");
  },
};
