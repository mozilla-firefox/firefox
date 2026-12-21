/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * @import { PanelList,  PanelItem } from "chrome://global/content/elements/panel-list.mjs"
 */

import { AppConstants } from "resource://gre/modules/AppConstants.sys.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

import {
  UrlbarProvider,
  UrlbarUtils,
} from "moz-src:///browser/components/urlbar/UrlbarUtils.sys.mjs";

import { UrlbarShared } from "chrome://browser/content/urlbar/UrlbarShared.mjs";

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  BrowserTestUtils: "resource://testing-common/BrowserTestUtils.sys.mjs",
  BrowserUIUtils: "resource:///modules/BrowserUIUtils.sys.mjs",
  ContentTaskUtils: "resource://testing-common/ContentTaskUtils.sys.mjs",
  DEFAULT_FORM_HISTORY_PARAM:
    "moz-src:///toolkit/components/search/SearchSuggestionController.sys.mjs",
  ExperimentAPI: "resource://nimbus/ExperimentAPI.sys.mjs",
  FormHistoryTestUtils:
    "resource://testing-common/FormHistoryTestUtils.sys.mjs",
  NimbusFeatures: "resource://nimbus/ExperimentAPI.sys.mjs",
  NimbusTestUtils: "resource://testing-common/NimbusTestUtils.sys.mjs",
  PrivateBrowsingUtils: "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
  ProvidersManager:
    "moz-src:///browser/components/urlbar/UrlbarProvidersManager.sys.mjs",
  SearchService: "moz-src:///toolkit/components/search/SearchService.sys.mjs",
  TestUtils: "resource://testing-common/TestUtils.sys.mjs",
  UrlbarChildController:
    "chrome://browser/content/urlbar/UrlbarChildController.mjs",
  UrlbarPrefs: "moz-src:///browser/components/urlbar/UrlbarPrefs.sys.mjs",
  UrlbarResult: "chrome://browser/content/urlbar/UrlbarResult.mjs",
  UrlbarSearchUtils:
    "moz-src:///browser/components/urlbar/UrlbarSearchUtils.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  sinon: "resource://testing-common/Sinon.sys.mjs",
});

XPCOMUtils.defineLazyServiceGetter(
  lazy,
  "clipboardHelper",
  "@mozilla.org/widget/clipboardhelper;1",
  Ci.nsIClipboardHelper
);

/**
 * Utility class for testing a `UrlbarInputBase` implementation, whichever
 * element hosts it and whichever process the element lives in.
 */
export class UrlbarInputBaseTestUtils {
  /**
   * @param {(window: ChromeWindow) => UrlbarInput} getUrlbarInputForWindow
   */
  constructor(getUrlbarInputForWindow) {
    this.#urlbar = getUrlbarInputForWindow;
  }

  /**
   * This maps the categories used by the FX_SEARCHBAR_SELECTED_RESULT_METHOD
   * histogram to its indexes in the `labels` array. This only needs to be
   * used by tests that need to map from category names to indexes in histogram
   * snapshots. Actual app code can use these category names directly when
   * they add to a histogram.
   */
  SELECTED_RESULT_METHODS = {
    enter: 0,
    enterSelection: 1,
    click: 2,
    arrowEnterSelection: 3,
    tabEnterSelection: 4,
    rightClickEnter: 5,
  };

  // Fallback to the console.
  info = console.log;

  /**
   * Running this init allows helpers to access test scope helpers, like Assert
   * and SimpleTest. Note this initialization is not enforced, thus helpers
   * should always check the properties set here and provide a fallback path.
   *
   * @param {object} scope The global scope where tests are being run.
   */
  init(scope) {
    if (!scope) {
      throw new Error(
        "Must initialize UrlbarInputBaseTestUtils with a test scope"
      );
    }
    // If you add other properties to `this`, null them in uninit().
    this.Assert = scope.Assert;
    this.info = scope.info;
    this.registerCleanupFunction = scope.registerCleanupFunction;

    if (Services.env.exists("XPCSHELL_TEST_PROFILE_DIR")) {
      this.initXPCShellDependencies();
    } else {
      // xpcshell doesn't support EventUtils.
      this.EventUtils = scope.EventUtils;
      this.SimpleTest = scope.SimpleTest;
    }

    this.registerCleanupFunction(() => {
      this.Assert = null;
      this.info = console.log;
      this.registerCleanupFunction = null;
      this.EventUtils = null;
      this.SimpleTest = null;
    });
  }

  /**
   * Registers a TestProvider that returns one URL result for empty searches,
   * so the view opens on an empty string.
   *
   * @param {UrlbarSapName} [sap]
   *   The SAP to register the provider for.
   */
  registerZeroPrefixProvider(sap = "urlbar") {
    let provider = new this.TestProvider({
      priority: Infinity,
      results: [
        new lazy.UrlbarResult({
          type: UrlbarShared.RESULT_TYPE.URL,
          source: UrlbarShared.RESULT_SOURCE.OTHER_LOCAL,
          payload: { url: "https://example.com/" },
        }),
      ],
    });
    provider.isActive = async context =>
      !context.searchString && !context.searchMode;
    let providersManager = lazy.ProvidersManager.getInstanceForSap(sap);
    providersManager.registerProvider(provider);
    this.registerCleanupFunction(() =>
      providersManager.unregisterProvider(provider)
    );
  }

  /**
   * Runs a task with this instance bound to a test scope, restoring whatever
   * binding it had afterwards. A content task gets a fresh sandbox per spawn
   * while the module is cached for the process, so an `Assert` kept past its
   * task would report into a finished one; binding for the task's duration
   * makes that window no wider than the task.
   *
   * @param {object} scope
   *   The scope to bind, as {@link init} takes it. Whatever it lacks is unbound
   *   for the duration.
   * @param {Function} fn
   *   The task to run.
   * @returns {Promise<any>}
   *   What `fn` returns.
   */
  async withScope(scope, fn) {
    const fields = [
      "Assert",
      "EventUtils",
      "SimpleTest",
      "info",
      "registerCleanupFunction",
    ];
    let saved = Object.fromEntries(fields.map(f => [f, this[f]]));
    Object.assign(this, Object.fromEntries(fields.map(f => [f, scope[f]])));
    this.info ??= console.log;
    try {
      return await fn();
    } finally {
      Object.assign(this, saved);
    }
  }

  /**
   * Registers a listener with a controller and hands back the listener as
   * registered, which is what `removeListener` matches on. A subclass driving a
   * controller in another realm overrides this to hand over something that
   * realm can read.
   *
   * @param {UrlbarChildController} controller
   * @param {object} listener
   * @returns {object}
   *   The registered listener.
   */
  addControllerListener(controller, listener) {
    controller.addListener(listener);
    return listener;
  }

  /**
   * The DOM test helpers to use on a node. A node in a content document gets the
   * content-task copy, since `BrowserTestUtils` registers window actors as it
   * loads and only a parent-process caller may do that.
   *
   * `nodePrincipal` is ChromeOnly, so a waiver hides it -- and a waived node is
   * by construction one in a content document, so falling through is right.
   *
   * @param {Node} node
   * @returns {{waitForEvent: Function, waitForMutationCondition: Function, isVisible: Function}}
   */
  #domTestUtils(node) {
    let doc = node.ownerDocument ?? node;
    return doc.nodePrincipal?.isSystemPrincipal
      ? lazy.BrowserTestUtils
      : lazy.ContentTaskUtils;
  }

  /**
   * @param {EventTarget} target
   * @param {string} eventName
   * @returns {Promise<Event>}
   */
  #waitForEvent(target, eventName) {
    return this.#domTestUtils(target).waitForEvent(
      target,
      eventName,
      false,
      null,
      // A custom element in a content document dispatches untrusted events, and
      // a privileged listener is given those only when it asks for them.
      true
    );
  }

  /**
   * @param {Element} element
   * @returns {boolean}
   */
  #isVisible(element) {
    return this.#domTestUtils(element).isVisible(element);
  }

  /**
   * Waits to a search to be complete.
   *
   * @param {ChromeWindow} win The window containing the urlbar
   * @returns {Promise<UrlbarQueryContext>}
   */
  async promiseSearchComplete(win) {
    let waitForQuery = async awaitedPromise => {
      let urlbar = this.#urlbar(win);
      // A query without results leaves the view closed, so also settle on the
      // query finishing. A pass that finds no newer query than the one already
      // awaited has nothing to wait for.
      if (
        !urlbar.view.isOpen &&
        urlbar.lastQueryContextPromise !== awaitedPromise
      ) {
        await new Promise(resolve => {
          let done = () => {
            urlbar.controller.removeListener(listener);
            resolve();
          };
          let listener = {
            onViewOpen: done,
            onQueryFinished: done,
            onQueryCancelled: done,
          };
          this.addControllerListener(urlbar.controller, listener);
        });
      }
      // Re-read `lastQueryContextPromise` after each await in case the query
      // was restarted (e.g., by the `reopenOnBlur` mechanism in
      // `promiseAutocompleteResultPopup`), and wait for the latest query.
      let promise;
      let context;
      do {
        promise = urlbar.lastQueryContextPromise;
        context = await promise;
      } while (urlbar.lastQueryContextPromise !== promise);
      return { context, promise };
    };
    let { context, promise } = await waitForQuery();
    if (this.#urlbar(win).searchMode) {
      // Search mode may start a second query.
      ({ context } = await waitForQuery(promise));
    }
    if (this.#urlbar(win).view.oneOffSearchButtons?._rebuilding) {
      await new Promise(resolve =>
        this.#urlbar(win).view.oneOffSearchButtons.addEventListener(
          "rebuild",
          resolve,
          {
            once: true,
          }
        )
      );
    }
    await this.promiseViewSettled(win);
    return context;
  }

  /**
   * Waits for the view to finish any transition it is running, so what it
   * paints and what it will accept a click on are its settled geometry. The
   * reveal transitions a clip, which takes hit testing with it, so a row is
   * laid out but not yet clickable part-way through, and a test that clicks
   * the moment a query finishes loses it to the clipped-away area.
   *
   * @param {ChromeWindow} win The window containing the urlbar
   */
  async promiseViewSettled(win) {
    let panel = this.#urlbar(win).view.panel;
    // Only the view's own transitions, which is the clip-path reveal. A CSS
    // animation can be set to run forever and would hang every caller of
    // this; a transition always has an end. finished rejects on one that is
    // cancelled, which is what the view interrupting its own run does, so
    // settle rather than throw.
    await Promise.allSettled(
      panel
        .getAnimations()
        .filter(
          animation =>
            /** @type {CSSTransition} */ (animation).transitionProperty
        )
        .map(animation => animation.finished)
    );
  }

  /**
   * Waits until an `UrlbarPrefs` preference holds the given value, checking the
   * current value first and otherwise observing subsequent changes, then
   * records an assertion. Handy for prefs a provider updates parent-side, which
   * land asynchronously over the actor message path.
   *
   * @param {string} pref
   *   The preference name, relative to the `browser.urlbar.` branch.
   * @param {number|string|boolean} value
   *   The value to wait for.
   * @param {string} message
   *   The message for the assertion recorded once the value is reached.
   */
  async waitForPrefValue(pref, value, message) {
    await lazy.TestUtils.waitForCondition(
      () => lazy.UrlbarPrefs.get(pref) === value,
      `Waiting for pref "${pref}" to become ${JSON.stringify(value)}`
    );
    this.Assert?.equal(lazy.UrlbarPrefs.get(pref), value, message);
  }

  /**
   * Starts a search for a given string and waits for the search to be complete.
   *
   * @param {object} options The options object.
   * @param {ChromeWindow} options.window The window containing the urlbar
   * @param {string} options.value the search string
   * @param {Function} options.waitForFocus The SimpleTest function
   * @param {boolean} [options.fireInputEvent] whether an input event should be
   *        used when starting the query (simulates the user's typing, sets
   *        urlbarOverrideValue, triggers engagement event telemetry, etc.)
   * @param {number} [options.selectionStart] The input's selectionStart
   * @param {number} [options.selectionEnd] The input's selectionEnd
   * @param {boolean} [options.reopenOnBlur] Whether this method should repoen
   *        the view if the input is blurred before the query finishes. This is
   *        necessary to work around spurious blurs in CI, which close the view
   *        and cancel the query, defeating the typical use of this method where
   *        your test waits for the query to finish. However, this behavior
   *        isn't always desired, for example if your test intentionally blurs
   *        the input before the query finishes. In that case, pass false.
   * @returns {Promise}
   *   The promise for the last query context.
   */
  async promiseAutocompleteResultPopup({
    window,
    value,
    waitForFocus,
    fireInputEvent = true,
    selectionStart = -1,
    selectionEnd = -1,
    reopenOnBlur = true,
  }) {
    if (this.SimpleTest) {
      await this.SimpleTest.promiseFocus(window);
    } else {
      await new Promise(resolve => waitForFocus(resolve, window));
    }

    const setup = () => {
      this.#urlbar(window).focus();
      // Using the value setter in some cases may trim and fetch unexpected
      // results, then pick an alternate path.
      if (
        lazy.UrlbarPrefs.get("trimURLs") &&
        value != lazy.BrowserUIUtils.trimURL(value)
      ) {
        this.#urlbar(window).setValue(value);
        fireInputEvent = true;
      } else {
        this.#urlbar(window).value = value;
      }
      if (selectionStart >= 0 && selectionEnd >= 0) {
        this.#urlbar(window).selectionEnd = selectionEnd;
        this.#urlbar(window).selectionStart = selectionStart;
      }

      // An input event will start a new search, so be careful not to start a
      // search if we fired an input event since that would start two searches.
      if (fireInputEvent) {
        // This is necessary to get the urlbar to set gBrowser.urlbarOverrideValue.
        this.fireInputEvent(window);
      } else {
        this.#urlbar(window).setPageProxyState("invalid");
        this.#urlbar(window).startQuery();
      }
    };
    setup();

    // In Linux TV test, as there is case that the input field lost the focus
    // until showing popup, timeout failure happens since the expected poup
    // never be shown. To avoid this, if losing the focus, retry setup to open
    // popup.
    if (reopenOnBlur) {
      this.#urlbar(window).inputField.addEventListener("blur", setup, {
        once: true,
      });
    }
    const result = await this.promiseSearchComplete(window);
    if (reopenOnBlur) {
      this.#urlbar(window).inputField.removeEventListener("blur", setup);
    }
    return result;
  }

  /**
   * Waits for a result to be added at a certain index. Since we implement lazy
   * results replacement, even if we have a result at an index, it may be
   * related to the previous query, this methods ensures the result is current.
   *
   * @param {ChromeWindow} win The window containing the urlbar
   * @param {number} index The index to look for
   * @throws {Error} When the index exceeds the number of available results
   */
  async waitForAutocompleteResultAt(win, index) {
    // TODO Bug 1530338: Quantum Bar doesn't yet implement lazy results replacement.
    await this.promiseSearchComplete(win);
    let container = this.getResultsContainer(win);
    if (index >= container.children.length) {
      throw new Error("Not enough results");
    }
    return container.children[index];
  }

  /**
   * Returns the oneOffSearchButtons object for the urlbar.
   *
   * @param {ChromeWindow} win The window containing the urlbar
   * @returns {object} The oneOffSearchButtons
   */
  getOneOffSearchButtons(win) {
    return this.#urlbar(win).view.oneOffSearchButtons;
  }

  /**
   * Returns a specific button of a result.
   *
   * @param {ChromeWindow} win The window containing the urlbar
   * @param {string} buttonName The name of the button, e.g. "menu", "0", etc.
   * @param {number} resultIndex The index of the result
   * @returns {HTMLSpanElement} The button
   */
  getButtonForResultIndex(win, buttonName, resultIndex) {
    return this.getRowAt(win, resultIndex).querySelector(
      `.urlbarView-button-${buttonName}`
    );
  }

  /**
   * Returns the UrlbarInput input element for the requested window.
   *
   * @param {ChromeWindow} window
   * @returns {UrlbarInput}
   */
  getUrlbar(window) {
    return this.#urlbar(window);
  }

  /**
   * Show the result menu button regardless of the result being hovered or
   + selected.
   *
   * @param {ChromeWindow} win The window containing the urlbar
   */
  disableResultMenuAutohide(win) {
    let container = this.getResultsContainer(win);
    let attr = "disable-resultmenu-autohide";
    container.toggleAttribute(attr, true);
    this.registerCleanupFunction?.(() => {
      container.toggleAttribute(attr, false);
    });
  }

  /**
   * Opens the result menu of a specific result.
   *
   * @param {ChromeWindow} win The window containing the urlbar
   * @param {object} [options] The options object.
   * @param {number} [options.resultIndex] The index of the result. Defaults
   *        to the current selected index.
   * @param {boolean} [options.byMouse] Whether to open the menu by mouse or
   *        keyboard.
   * @param {string} [options.activationKey] Key to activate the button with,
   *        defaults to KEY_Enter.
   */
  async openResultMenu(
    win,
    {
      resultIndex = this.#urlbar(win).view.selectedRowIndex,
      byMouse = false,
      activationKey = "KEY_Enter",
    } = {}
  ) {
    this.Assert?.ok(this.#urlbar(win).view.isOpen, "view should be open");
    let menuButton = this.getButtonForResultIndex(
      win,
      "result-menu",
      resultIndex
    );
    this.Assert?.ok(
      menuButton,
      `found the menu button at result index ${resultIndex}`
    );
    let promiseMenuOpen = this.#waitForEvent(
      this.#urlbar(win).view.resultMenu,
      "shown"
    );
    if (byMouse) {
      this.info(
        `synthesizing mousemove on row to make the menu button visible`
      );
      await this.EventUtils.promiseElementReadyForUserInput(
        menuButton.closest(".urlbarView-row"),
        win,
        this.info
      );
      this.info(`got mousemove, now clicking the menu button`);
      this.EventUtils.synthesizeMouseAtCenter(menuButton, {}, win);
      this.info(`waiting for the menu popup to open via mouse`);
    } else {
      this.info(`selecting the result at index ${resultIndex}`);
      while (this.#urlbar(win).view.selectedRowIndex != resultIndex) {
        this.EventUtils.synthesizeKey("KEY_ArrowDown", {}, win);
      }
      if (this.getSelectedElement(win) != menuButton) {
        this.EventUtils.synthesizeKey("KEY_Tab", {}, win);
      }
      this.Assert?.equal(
        this.getSelectedElement(win),
        menuButton,
        `selected the menu button at result index ${resultIndex}`
      );
      this.EventUtils.synthesizeKey(activationKey, {}, win);
      this.info(`waiting for ${activationKey} to open the menu popup`);
    }
    await promiseMenuOpen;
    this.Assert?.ok(
      this.#urlbar(win).view.resultMenu.hasAttribute("open"),
      "Checking popup state"
    );
  }

  /**
   * Opens the result menu of a specific result and gets a menu item by either
   * accesskey or command name. Either `accesskey` or `command` must be given.
   *
   * @param {object} options
   *   The options object.
   * @param {ChromeWindow} options.window
   *   The window containing the urlbar.
   * @param {string} [options.accesskey]
   *   The access key of the menu item to return.
   * @param {string} [options.command]
   *   The command name of the menu item to return.
   * @param {number} [options.resultIndex]
   *   The index of the result. Defaults to the current selected index.
   * @param {boolean} [options.openByMouse]
   *   Whether to open the menu by mouse or keyboard.
   * @param {Array} [options.submenuSelectors]
   *   If the command is in the top-level result menu, leave this as an empty
   *   array. If it's in a submenu, set this to an array where each element i is
   *   a selector that can be used to get the i'th menu item that opens a
   *   submenu.
   * @returns {Promise<XULElement>}
   *   Returns the menu item element.
   */
  async openResultMenuAndGetItem({
    window,
    accesskey,
    command,
    resultIndex = this.#urlbar(window).view.selectedRowIndex,
    openByMouse = false,
    submenuSelectors = [],
  }) {
    await this.openResultMenu(window, { resultIndex, byMouse: openByMouse });

    // Open the sequence of submenus that contains the item.
    for (let selector of submenuSelectors) {
      let menuitem =
        this.#urlbar(window).view.resultMenu.querySelector(selector);
      if (!menuitem) {
        throw new Error("Submenu item not found for selector: " + selector);
      }

      let promisePopup = this.#waitForEvent(
        this.#urlbar(window).view.resultMenu,
        "shown"
      );

      this.info("Clicking submenu item with selector: " + selector);
      this.EventUtils.synthesizeMouseAtCenter(menuitem, {}, window);

      this.info("Waiting for submenu popupshown event");
      await promisePopup;
      this.info("Got the submenu popupshown event");
    }

    // Now get the item.
    let menuitem;
    if (accesskey) {
      await lazy.TestUtils.waitForCondition(() => {
        menuitem = this.#urlbar(window).view.resultMenu.querySelector(
          `panel-item[accesskey=${accesskey}]`
        );
        return menuitem;
      }, "Waiting for strings to load");
    } else if (command) {
      menuitem = this.#urlbar(window).view.resultMenu.querySelector(
        `panel-item[data-command=${command}]`
      );
    } else {
      throw new Error("accesskey or command must be specified");
    }

    return menuitem;
  }

  /**
   * Opens the result menu of a specific result and presses an access key to
   * activate a menu item.
   *
   * @param {ChromeWindow} win The window containing the urlbar
   * @param {string} accesskey The access key to press once the menu is open
   * @param {object} [options] The options object.
   * @param {number} [options.resultIndex] The index of the result. Defaults
   *        to the current selected index.
   * @param {boolean} [options.openByMouse] Whether to open the menu by mouse
   *        or keyboard.
   */
  async openResultMenuAndPressAccesskey(
    win,
    accesskey,
    {
      resultIndex = this.#urlbar(win).view.selectedRowIndex,
      openByMouse = false,
    } = {}
  ) {
    let menuitem = await this.openResultMenuAndGetItem({
      accesskey,
      resultIndex,
      openByMouse,
      window: win,
    });
    if (!menuitem) {
      throw new Error("Menu item not found for accesskey: " + accesskey);
    }

    this.info(`pressing access key (${accesskey}) to activate menu item`);
    this.EventUtils.synthesizeKey(accesskey, {}, win);
  }

  /**
   * Opens the result menu of a specific result and clicks a menu item with a
   * specified command name.
   *
   * @param {ChromeWindow} win
   *   The window containing the urlbar.
   * @param {string|Array} commandOrArray
   *   If the command is in the top-level result menu, set this to the command
   *   name. If it's in a submenu, set this to an array where each element i is
   *   a selector that can be used to click the i'th menu item that opens a
   *   submenu, and the last element is the command name.
   * @param {object} options
   *   The options object.
   * @param {number} [options.resultIndex]
   *   The index of the result. Defaults to the current selected index.
   * @param {boolean} [options.openByMouse]
   *   Whether to open the menu by mouse or keyboard.
   */
  async openResultMenuAndClickItem(
    win,
    commandOrArray,
    {
      resultIndex = this.#urlbar(win).view.selectedRowIndex,
      openByMouse = false,
    } = {}
  ) {
    let submenuSelectors = Array.isArray(commandOrArray)
      ? commandOrArray
      : [commandOrArray];
    let command = submenuSelectors.pop();

    let menuitem = await this.openResultMenuAndGetItem({
      resultIndex,
      openByMouse,
      command,
      submenuSelectors,
      window: win,
    });

    if (!menuitem) {
      throw new Error("Menu item not found for command: " + command);
    }

    let promiseCommand = this.#waitForEvent(
      this.#urlbar(win).view.resultMenu,
      "click"
    );

    this.info("Clicking menu item with command: " + command);
    this.EventUtils.synthesizeMouseAtCenter(menuitem, {}, win);
    await promiseCommand;
  }

  /**
   * Finds a non-autofill result matching the given URL and type in the
   * currently open results panel, selects it with arrow keys, and presses
   * Enter to load it. The search must be complete before calling this, since
   * it starts with a synchronous getResultCount call.
   *
   * @param {ChromeWindow} win The window containing the urlbar.
   * @param {string} url The URL to match against the result's payload.
   * @param {number} [type] The UrlbarShared.RESULT_TYPE to match.
   *   Defaults to RESULT_TYPE.URL.
   */
  async pickResultAndWaitForLoad(
    win,
    url,
    type = UrlbarShared.RESULT_TYPE.URL
  ) {
    let resultCount = this.getResultCount(win);
    let targetIndex = -1;
    for (let i = 0; i < resultCount; i++) {
      let d = await this.getDetailsOfResultAt(win, i);
      if (
        !d.autofill &&
        d.result.payload.url === url &&
        d.result.type === type
      ) {
        targetIndex = i;
        break;
      }
    }
    this.Assert.notEqual(targetIndex, -1, "Should find the result in panel");

    let loadPromise = lazy.BrowserTestUtils.browserLoaded(
      win.gBrowser.selectedBrowser
    );
    while (this.getSelectedRowIndex(win) !== targetIndex) {
      this.EventUtils.synthesizeKey("KEY_ArrowDown", {}, win);
    }
    this.EventUtils.synthesizeKey("KEY_Enter", {}, win);
    await loadPromise;
  }

  /**
   * Returns true if the oneOffSearchButtons are visible.
   *
   * @param {ChromeWindow} win The window containing the urlbar
   * @returns {boolean} True if the buttons are visible.
   */
  getOneOffSearchButtonsVisible(win) {
    let buttons = this.getOneOffSearchButtons(win);
    return buttons.style.display != "none" && !buttons.container.hidden;
  }

  /**
   * Gets an abstracted representation of the result at an index.
   *
   * @param {ChromeWindow} win The window containing the urlbar
   * @param {number} index The index to look for
   * @returns {Promise<object>} An object with numerous properties describing the result.
   */
  async getDetailsOfResultAt(win, index) {
    let element = await this.waitForAutocompleteResultAt(win, index);
    let details = {};
    let result = element.result;
    details.result = result;
    let { url, postData } = this.getUrlAndPostData(result);
    details.url = url;
    details.postData = postData;
    details.type = result.type;
    details.source = result.source;
    details.heuristic = result.heuristic;
    details.autofill = !!result.autofill;
    details.image =
      element.getElementsByClassName("urlbarView-favicon")[0]?.src;
    details.title = result.getDisplayableValueAndHighlights("title").value;
    details.tags = "tags" in result.payload ? result.payload.tags : [];
    details.isSponsored = result.payload.isSponsored;
    details.userContextId = result.payload.userContext?.id;
    let actions = element.getElementsByClassName("urlbarView-action");
    let urls = element.getElementsByClassName("urlbarView-url");
    let typeIcon = element.querySelector(".urlbarView-type-icon");
    await win.document.l10n.translateFragment(element);
    let title = element.getElementsByClassName("urlbarView-title")[0];
    if (
      title &&
      result.payload.titleL10n &&
      !element.hasAttribute("restyled-search")
    ) {
      // Localized titles are added once they're translated.
      let { id, args } = result.payload.titleL10n;
      let expected = new win.DOMParser().parseFromString(
        await win.document.l10n.formatValue(id, args),
        "text/html"
      ).body.textContent;
      await this.#domTestUtils(title).waitForMutationCondition(
        title,
        { childList: true, subtree: true, characterData: true },
        () => title.textContent == expected
      );
    }
    details.displayed = {
      title: title?.textContent,
      action: actions.length ? actions[0].textContent : null,
      url: urls.length ? urls[0].textContent : null,
      typeIcon: typeIcon
        ? win.getComputedStyle(typeIcon)["background-image"]
        : null,
    };
    details.element = {
      action: element.getElementsByClassName("urlbarView-action")[0],
      row: element,
      separator: element.getElementsByClassName(
        "urlbarView-title-separator"
      )[0],
      title: element.getElementsByClassName("urlbarView-title")[0],
      url: element.getElementsByClassName("urlbarView-url")[0],
    };
    if (details.type == UrlbarShared.RESULT_TYPE.SEARCH) {
      details.searchParams = {
        engine: result.payload.engine,
        keyword: result.payload.keyword,
        query: result.payload.query,
        suggestion: result.payload.suggestion,
        inPrivateWindow: result.payload.inPrivateWindow,
        isPrivateEngine: result.payload.isPrivateEngine,
      };
    } else if (details.type == UrlbarShared.RESULT_TYPE.KEYWORD) {
      details.keyword = result.payload.keyword;
    } else if (details.type == UrlbarShared.RESULT_TYPE.DYNAMIC) {
      details.dynamicType = result.payload.dynamicType;
    }
    return details;
  }

  /**
   * The url and post data a result would load, as `getDetailsOfResultAt`
   * reports them. Resolving a search result's url takes the search service, so
   * an input in a content process leaves this to its parent-side facade.
   *
   * @param {UrlbarResult} result
   * @returns {{url: ?string, postData: ?nsIInputStream}}
   */
  getUrlAndPostData(result) {
    return UrlbarUtils.getUrlFromResult(result);
  }

  /**
   * Gets the currently selected element.
   *
   * @param {ChromeWindow} win The window containing the urlbar.
   * @returns {HtmlElement|XulElement} The selected element.
   */
  getSelectedElement(win) {
    return this.#urlbar(win).view.selectedElement || null;
  }

  /**
   * Gets the index of the currently selected element.
   *
   * @param {ChromeWindow} win The window containing the urlbar.
   * @returns {number} The selected index.
   */
  getSelectedElementIndex(win) {
    return this.#urlbar(win).view.selectedElementIndex;
  }

  /**
   * Gets the row at a specific index.
   *
   * @param {ChromeWindow} win The window containing the urlbar.
   * @param {number} index The index to look for.
   * @returns {HTMLElement|XulElement} The selected row.
   */
  getRowAt(win, index) {
    return this.getResultsContainer(win).children.item(index);
  }

  /**
   * Gets the currently selected row. If the selected element is a descendant of
   * a row, this will return the ancestor row.
   *
   * @param {ChromeWindow} win The window containing the urlbar.
   * @returns {HTMLElement|XulElement} The selected row.
   */
  getSelectedRow(win) {
    return this.getRowAt(win, this.getSelectedRowIndex(win));
  }

  /**
   * Gets the index of the currently selected element.
   *
   * @param {ChromeWindow} win The window containing the urlbar.
   * @returns {number} The selected row index.
   */
  getSelectedRowIndex(win) {
    return this.#urlbar(win).view.selectedRowIndex;
  }

  /**
   * Selects the element at the index specified.
   *
   * @param {ChromeWindow} win The window containing the urlbar.
   * @param {number} index The index to select.
   */
  setSelectedRowIndex(win, index) {
    this.#urlbar(win).view.selectedRowIndex = index;
  }

  /**
   * Gets the results container div for the address bar.
   *
   * @param {ChromeWindow} win
   * @returns {HTMLDivElement}
   */
  getResultsContainer(win) {
    return this.#urlbar(win).view.panel.querySelector(".urlbarView-results");
  }

  /**
   * Returns a promise resolved when the picked result's provider has handled the
   * engagement (its `onEngagement` hook ran). Set it up before triggering the
   * engagement, since the notification can land as soon as the pick is processed
   * (and a round-trip later on the actor message path). Lets a test await a
   * provider's parent-side engagement side effect.
   *
   * @param {ChromeWindow} win The window containing the urlbar.
   * @returns {Promise} Resolved when a provider's `onEngagement` has run.
   */
  promiseProviderEngagement(win) {
    let { controller } = this.#urlbar(win);
    let { promise, resolve } = Promise.withResolvers();
    let registered = this.addControllerListener(controller, {
      onProviderEngagement() {
        controller.removeListener(registered);
        resolve();
      },
    });
    return promise;
  }

  /**
   * Gets the number of results.
   * You must wait for the query to be complete before using this.
   *
   * @param {ChromeWindow} win The window containing the urlbar
   * @returns {number} the number of results.
   */
  getResultCount(win) {
    return this.getResultsContainer(win).children.length;
  }

  /**
   * Ensures at least one search suggestion is present.
   *
   * @param {ChromeWindow} win The window containing the urlbar
   * @returns {Promise<number>}
   *   The index of the first suggestion
   * @throws {Error} When the index exceeds the number of available results
   */
  promiseSuggestionsPresent(win) {
    // TODO Bug 1530338: Quantum Bar doesn't yet implement lazy results replacement. When
    // we do that, we'll have to be sure the suggestions we find are relevant
    // for the current query. For now let's just wait for the search to be
    // complete.
    return this.promiseSearchComplete(win).then(context => {
      // Look for search suggestions. For a urlbar in a content process, a
      // callback another realm's `findIndex` invokes gets its results
      // Xray-wrapped, and an Xray over a class instance reads every property as
      // undefined.
      let firstSearchSuggestionIndex = context.results.findIndex(result => {
        result = Cu.waiveXrays(result);
        return (
          result.type == UrlbarShared.RESULT_TYPE.SEARCH &&
          result.payload.suggestion
        );
      });
      if (firstSearchSuggestionIndex == -1) {
        throw new Error("Cannot find a search suggestion");
      }
      return firstSearchSuggestionIndex;
    });
  }

  /**
   * Waits for the given number of connections to an http server.
   *
   * @param {object} httpserver an HTTP Server instance
   * @param {number} count Number of connections to wait for
   * @returns {Promise} resolved when all the expected connections were started.
   */
  promiseSpeculativeConnections(httpserver, count) {
    if (!httpserver) {
      throw new Error("Must provide an http server");
    }
    return lazy.TestUtils.waitForCondition(
      () => httpserver.connectionNumber == count,
      "Waiting for speculative connection setup"
    );
  }

  /**
   * Waits for the popup to be shown.
   *
   * @param {ChromeWindow} win The window containing the urlbar
   * @param {Function} openFn Function to be used to open the popup.
   * @returns {Promise} resolved once the popup is closed
   */
  async promisePopupOpen(win, openFn) {
    if (!openFn) {
      throw new Error("openFn should be supplied to promisePopupOpen");
    }
    await openFn();
    let urlbar = this.#urlbar(win);
    if (urlbar.view.isOpen) {
      return;
    }
    this.info("Waiting for the urlbar view to open");
    await new Promise(resolve => {
      this.addControllerListener(urlbar.controller, {
        onViewOpen() {
          urlbar.controller.removeListener(this);
          resolve();
        },
      });
    });
    this.info("Urlbar view opened");
  }

  /**
   * Waits for the popup to be hidden.
   *
   * @param {ChromeWindow} win The window containing the urlbar
   * @param {Function} [closeFn] Function to be used to close the popup, if not
   *        supplied it will default to a closing the popup directly.
   * @returns {Promise} resolved once the popup is closed
   */
  async promisePopupClose(win, closeFn = null) {
    let urlbar = this.#urlbar(win);
    let closePromise = new Promise(resolve => {
      if (!urlbar.view.isOpen) {
        resolve();
        return;
      }
      this.addControllerListener(urlbar.controller, {
        onViewClose() {
          urlbar.controller.removeListener(this);
          resolve();
        },
      });
    });
    if (closeFn) {
      this.info("Awaiting custom close function");
      await closeFn();
      this.info("Done awaiting custom close function");
    } else {
      this.info("Closing the view directly");
      urlbar.view.close();
    }
    this.info("Waiting for the view to close");
    await closePromise;
    // The view keeps the top layer, and the input keeps its open geometry,
    // until the collapse finishes, so a caller reading either straight after
    // this would read the state the view is on its way out of.
    await this.promiseViewSettled(win);
    this.info("Urlbar view closed");
  }

  /**
   * Returns a promise that resolves the next time the given controller
   * notification is dispatched. Useful for awaiting an effect that arrives
   * asynchronously on the actor message path (e.g. a result dismissal) while
   * resolving synchronously on the in-process path. Register it before
   * triggering the effect.
   *
   * @param {ChromeWindow} win The window containing the urlbar.
   * @param {string} notification The listener method name, e.g.
   *   "onQueryResultRemoved".
   * @returns {Promise<any[]>} Resolves with the notification's arguments.
   */
  promiseControllerNotification(win, notification) {
    let { controller } = this.#urlbar(win);
    return new Promise(resolve => {
      let registered = this.addControllerListener(controller, {
        [notification](...args) {
          controller.removeListener(registered);
          resolve(args);
        },
      });
    });
  }

  /**
   * Open the input field context menu and run a task on it.
   *
   * @param {ChromeWindow} win the current window
   * @param {(popup: MozMenuPopup) => Promise<void>|void} task
   *   A task function to run. Gets the contextmenu popup as argument.
   */
  async withContextMenu(win, task) {
    let cxmenu = win.EditContextMenu.popup;
    let openPromise = this.#waitForEvent(cxmenu, "popupshown");
    this.EventUtils.synthesizeMouseAtCenter(
      this.#urlbar(win).inputField,
      {
        type: "contextmenu",
        button: 2,
      },
      win
    );
    await openPromise;
    // On Mac sometimes the menuitems are not ready.
    await new Promise(win.requestAnimationFrame);
    try {
      await task(cxmenu);
    } finally {
      // Close the context menu if the task didn't pick anything.
      if (cxmenu.state == "open" || cxmenu.state == "showing") {
        let closePromise = this.#waitForEvent(cxmenu, "popuphidden");
        cxmenu.hidePopup();
        await closePromise;
      }
    }
  }

  /**
   * Opens the moz-urlbar context menu by synthesizing a click.
   * Activates a menu item that is specified by an id.
   *
   * @param {ChromeWindow} win
   *   The current window.
   * @param {string} anonid
   *   Identifier of a menu item of the url bar context menu.
   * @returns {Promise<void>}
   *   The menuitem that has the corresponding identifier.
   */
  async activateContextMenuItem(win, anonid) {
    await this.withContextMenu(win, popup => {
      // The menu is shared between inputs and an item set outlives the input
      // that added it (bug 2066238), so a hidden duplicate can come first.
      let menuitem = popup.querySelector(`[anonid="${anonid}"]:not([hidden])`);
      this.Assert.ok(this.#isVisible(menuitem), "Menu item is visible");
      this.Assert.ok(!menuitem.disabled, "Menu item enabled");
      menuitem.closest("menupopup").activateItem(menuitem);
    });
  }

  /**
   * Opens the moz-urlbar context menu by synthesizing a click.
   * Returns a menu item that is specified by an id.
   *
   * @param {ChromeWindow} win
   *   The current window.
   * @param {string} anonid
   *   Identifier of a menu item of the url bar context menu.
   * @returns {Promise<MozMenuItem>}
   *   The menuitem that has the corresponding identifier.
   */
  async getContextMenuItem(win, anonid) {
    let menuitem;
    await this.withContextMenu(win, popup => {
      menuitem = popup.querySelector(`[anonid="${anonid}"]:not([hidden])`);
    });
    return menuitem;
  }

  /**
   * @param {ChromeWindow} win The browser window
   * @returns {boolean} Whether the popup is open
   */
  isPopupOpen(win) {
    return this.#urlbar(win).view.isOpen;
  }

  /**
   * Asserts that the result and element carried by an `onEngagement` details
   * match what the view presented. `onEngagement` runs parent-side, so on the
   * message path the details are wire-reconstructed: `element` is dropped (a
   * DOM node can't cross the actor boundary) and `result` is a wire copy
   * resolved back to the live result by its stable `id`, not the view row's
   * result object. So the result is compared by `id`, and the element is
   * expected to be null on the message path.
   *
   * @param {UrlbarResult} pickedResult
   *   The result carried by the engagement details.
   * @param {Element} pickedElement
   *   The element carried by the engagement details.
   * @param {UrlbarResult} expectedResult
   *   The result the view presented.
   * @param {Element} expectedElement
   *   The element the view presented.
   * @param {object} [options]
   * @param {boolean} [options.usesMessagePath]
   *   Whether the input took the message path. Defaults to what the pref says,
   *   which is the answer for an input in a chrome window; one in a content
   *   document takes that path whatever the pref.
   */
  assertPickedResult(
    pickedResult,
    pickedElement,
    expectedResult,
    expectedElement,
    { usesMessagePath = lazy.UrlbarPrefs.get("ipc.chromeMessagePassing") } = {}
  ) {
    this.Assert.equal(
      pickedResult.id,
      expectedResult.id,
      "Picked result has the expected id"
    );
    if (usesMessagePath) {
      this.Assert.equal(
        pickedElement,
        null,
        "Picked element is null on the message path"
      );
    } else {
      this.Assert.equal(pickedElement, expectedElement, "Picked element");
    }
  }

  /**
   * Asserts that the input is in a given search mode, or no search mode. Can
   * only be used if UrlbarTestUtils has been initialized with init().
   *
   * @param {ChromeWindow} window
   *   The browser window.
   * @param {object} expectedSearchMode
   *   The expected search mode object.
   */
  async assertSearchMode(window, expectedSearchMode) {
    // Entering and exiting search mode resolves the engine through the engine
    // store, which is asynchronous on the message path, so let the mode settle
    // before asserting.
    await lazy.TestUtils.waitForCondition(
      () => !!this.#urlbar(window).searchMode == !!expectedSearchMode
    ).catch(() => {
      // waitForCondition rejects once it stops polling. The mode never reached
      // the expected state, which the assertions below report precisely.
    });

    // Wait for current query because we will inspect the results.
    let lastQuery;
    while (lastQuery != this.#urlbar(window).lastQueryContextPromise) {
      lastQuery = this.#urlbar(window).lastQueryContextPromise;
      await lastQuery;
    }

    this.Assert.equal(
      !!this.#urlbar(window).searchMode,
      this.#urlbar(window).hasAttribute("searchmode"),
      "Urlbar should never be in search mode without the corresponding attribute."
    );

    this.Assert.equal(
      !!this.#urlbar(window).searchMode,
      !!expectedSearchMode,
      "searchMode should exist on moz-urlbar"
    );

    let results = this.#urlbar(window).querySelector(".urlbarView-results");
    this.Assert.equal(
      results.hasAttribute("actionmode"),
      this.#urlbar(window).searchMode?.source ==
        UrlbarShared.RESULT_SOURCE.ACTIONS &&
        !!this.getResultsContainer(window).children.length,
      "Urlbar results have proper actionmode attribute"
    );

    if (!expectedSearchMode) {
      // Check the input's placeholder.
      const prefName =
        "browser.urlbar.placeholderName" +
        (lazy.PrivateBrowsingUtils.isWindowPrivate(window) ? ".private" : "");
      let engineName = Services.prefs.getStringPref(prefName, "");
      let keywordEnabled = UrlbarShared.keywordEnabled(
        this.#urlbar(window).sapName
      );

      let expectedPlaceholder;
      if (!UrlbarShared.navigationEnabled(this.#urlbar(window).sapName)) {
        expectedPlaceholder = { id: "searchbar-input" };
      } else if (keywordEnabled && engineName) {
        expectedPlaceholder = {
          id: "urlbar-placeholder-with-name",
          args: { name: engineName },
        };
      } else if (keywordEnabled && !engineName) {
        expectedPlaceholder = { id: "urlbar-placeholder" };
      } else {
        expectedPlaceholder = { id: "urlbar-placeholder-keyword-disabled" };
      }

      await lazy.TestUtils.waitForCondition(() => {
        let l10nAttributes = window.document.l10n.getAttributes(
          this.#urlbar(window).inputField
        );
        return (
          l10nAttributes.id == expectedPlaceholder.id &&
          l10nAttributes.args?.name == expectedPlaceholder.args?.name
        );
      });
      this.Assert.ok(
        true,
        "Expected placeholder l10n when search mode is inactive"
      );
      return;
    }

    // Default to full search mode for less verbose tests.
    expectedSearchMode = { ...expectedSearchMode };
    if (!expectedSearchMode.hasOwnProperty("isPreview")) {
      expectedSearchMode.isPreview = false;
    }

    let inParentProcess =
      Services.appinfo.processType == Services.appinfo.PROCESS_TYPE_DEFAULT;
    if (
      expectedSearchMode.engineName &&
      !expectedSearchMode.hasOwnProperty("isGeneralPurposeEngine")
    ) {
      if (!inParentProcess) {
        // The search service is parent-only.
        throw new Error(
          "isGeneralPurposeEngine must be supplied in content processes."
        );
      }
      let engine = lazy.SearchService.getEngineByName(
        expectedSearchMode.engineName
      );
      expectedSearchMode.isGeneralPurposeEngine = engine.isGeneralPurposeEngine;
    }

    // expectedSearchMode may come from UrlbarShared.LOCAL_SEARCH_MODES.  The
    // objects in that array include useful metadata like icon URIs and pref
    // names that are not usually included in actual search mode objects.  For
    // convenience, ignore those properties if they aren't also present in the
    // urlbar's actual search mode object.
    let ignoreProperties = [
      "icon",
      "keyId",
      "pref",
      "restrict",
      "telemetryLabel",
      "uiLabel",
    ];
    for (let prop of ignoreProperties) {
      if (
        prop in expectedSearchMode &&
        !(prop in this.#urlbar(window).searchMode)
      ) {
        this.info(
          `Ignoring unimportant property '${prop}' in expected search mode`
        );
        delete expectedSearchMode[prop];
      }
    }

    this.Assert.deepEqual(
      this.#urlbar(window).searchMode,
      expectedSearchMode,
      "Expected searchMode"
    );

    // Only the addressbar still has the legacy search mode indicator.
    if (this.#urlbar(window).sapName == "urlbar") {
      // Check the textContent and l10n attributes of the indicator and label.
      let expectedTextContent = "";
      let expectedL10n = { id: null, args: null };
      if (expectedSearchMode.engineName) {
        expectedTextContent = expectedSearchMode.engineName;
      } else if (expectedSearchMode.source) {
        let name = UrlbarShared.getResultSourceName(expectedSearchMode.source);
        this.Assert.ok(name, "Expected result source should have a name");
        expectedL10n = { id: `urlbar-search-mode-${name}`, args: null };
      } else {
        this.Assert.ok(false, "Unexpected searchMode");
      }

      if (expectedTextContent) {
        this.Assert.equal(
          this.#urlbar(window)._searchModeIndicatorTitle.textContent,
          expectedTextContent,
          "Expected textContent"
        );
      }
      this.Assert.deepEqual(
        window.document.l10n.getAttributes(
          this.#urlbar(window)._searchModeIndicatorTitle
        ),
        expectedL10n,
        "Expected l10n"
      );
    }

    // Check the input's placeholder.
    let expectedPlaceholderL10n;
    if (!UrlbarShared.navigationEnabled(this.#urlbar(window).sapName)) {
      // The toolbar search bar's placeholder stays constant.
      expectedPlaceholderL10n = {
        id: "searchbar-input",
        args: null,
      };
    } else if (expectedSearchMode.engineName) {
      expectedPlaceholderL10n = {
        id: expectedSearchMode.isGeneralPurposeEngine
          ? "urlbar-placeholder-search-mode-web-2"
          : "urlbar-placeholder-search-mode-other-engine",
        args: { name: expectedSearchMode.engineName },
      };
    } else if (expectedSearchMode.source) {
      let name = UrlbarShared.getResultSourceName(expectedSearchMode.source);
      expectedPlaceholderL10n = {
        id: `urlbar-placeholder-search-mode-other-${name}`,
        args: null,
      };
    }
    this.Assert.deepEqual(
      window.document.l10n.getAttributes(this.#urlbar(window).inputField),
      expectedPlaceholderL10n,
      "Expected placeholder l10n when search mode is active"
    );

    // If this is an engine search mode, check that all results are either
    // search results with the same engine or have the same host as the engine,
    // except the result to visit a typed URL. Search mode preview can show
    // other results since it is not supposed to start a query.
    if (
      expectedSearchMode.engineName &&
      !expectedSearchMode.isPreview &&
      this.isPopupOpen(window)
    ) {
      let historyInSearchMode = lazy.UrlbarPrefs.get(
        "unifiedSearchButton.historyInSearchMode"
      );
      let resultCount = this.getResultCount(window);
      for (let i = 0; i < resultCount; i++) {
        let result = await this.getDetailsOfResultAt(window, i);
        if (result.source == UrlbarShared.RESULT_SOURCE.SEARCH) {
          // With historyInSearchMode, results offering to switch to another
          // engine's search mode, like search shortcuts, can show too.
          if (
            !historyInSearchMode ||
            !result.result.payload.providesSearchMode
          ) {
            this.Assert.equal(
              expectedSearchMode.engineName,
              result.searchParams.engine,
              "Search mode result matches engine name."
            );
          }
        } else if (
          !historyInSearchMode &&
          inParentProcess &&
          result.result.providerName != "UrlbarProviderSearchModeUrl"
        ) {
          // The search service is only available in the main process.
          // Skip the check in child processes.
          let engine = lazy.SearchService.getEngineByName(
            expectedSearchMode.engineName
          );
          let engineRootDomain =
            lazy.UrlbarSearchUtils.getRootDomainFromEngine(engine);
          let resultUrl = new URL(result.url);
          this.Assert.ok(
            resultUrl.hostname.includes(engineRootDomain),
            "Search mode result matches engine host."
          );
        }
      }
    }
  }

  /**
   * Asserts a search term is in the url bar and state values are what they
   * should be. Can only be used if UrlbarTestUtils has been initialized with
   * init().
   *
   * @param {ChromeWindow} window
   *   The browser window.
   * @param {string} searchString
   *   String that should be matched in the url bar.
   * @param {object} [options]
   *   Options for the assertions.
   * @param {string} [options.pageProxyState]
   *   The pageproxystate that should be expected.
   * @param {string} [options.urlbarOverrideValue]
   *   The urlbarOverrideValue that should be expected.
   * @param {boolean} [options.persistSearchTerms]
   *   Whether the persistsearchterms attribute should be expected.
   */
  assertSearchStringIsInUrlbar(
    window,
    searchString,
    {
      pageProxyState = "invalid",
      urlbarOverrideValue = searchString,
      persistSearchTerms = true,
    } = {}
  ) {
    if (this.#urlbar(window).sapName != "urlbar") {
      throw new Error(
        "Persisted search terms are only supported in the address bar"
      );
    }
    this.Assert.equal(
      this.#urlbar(window).value,
      searchString,
      `Search string should be the urlbar value.`
    );
    let state = this.#urlbar(window).getBrowserState(
      window.gBrowser.selectedBrowser
    );
    this.Assert.equal(
      state.persist?.searchTerms,
      searchString,
      `Search terms should match.`
    );
    this.Assert.equal(
      window.gBrowser.urlbarOverrideValue,
      urlbarOverrideValue,
      "urlbarOverrideValue should match."
    );
    this.Assert.equal(
      this.#urlbar(window).getAttribute("pageproxystate"),
      pageProxyState,
      "Pageproxystate should match."
    );
    if (persistSearchTerms) {
      this.Assert.ok(
        this.#urlbar(window).hasAttribute("persistsearchterms"),
        "Urlbar has persistsearchterms attribute."
      );
    } else {
      this.Assert.ok(
        !this.#urlbar(window).hasAttribute("persistsearchterms"),
        "Urlbar does not have persistsearchterms attribute."
      );
    }
  }

  /**
   * Enters search mode by clicking a one-off.  The view must already be open
   * before you call this. Can only be used if UrlbarTestUtils has been
   * initialized with init().
   *
   * @param {ChromeWindow} window
   *   The window to operate on.
   * @param {object} searchMode
   *   If given, the one-off matching this search mode will be clicked; it
   *   should be a full search mode object as described in
   *   UrlbarInput.setSearchMode.  If not given, the first one-off is clicked.
   */
  async enterSearchMode(window, searchMode = null) {
    this.info(`Enter Search Mode ${JSON.stringify(searchMode)}`);

    // Ensure any pending query is complete.
    await this.promiseSearchComplete(window);

    // Ensure the the one-offs are finished rebuilding and visible.
    let oneOffs = this.getOneOffSearchButtons(window);
    await lazy.TestUtils.waitForCondition(
      () => !oneOffs._rebuilding,
      "Waiting for one-offs to finish rebuilding"
    );
    this.Assert.equal(
      UrlbarTestUtils.getOneOffSearchButtonsVisible(window),
      true,
      "One-offs are visible"
    );

    let buttons = oneOffs.getSelectableButtons(true);
    if (!searchMode) {
      searchMode = { engineName: buttons[0].engine.name };
      let engine = lazy.SearchService.getEngineByName(searchMode.engineName);
      if (engine.isGeneralPurposeEngine) {
        searchMode.source = UrlbarShared.RESULT_SOURCE.SEARCH;
      }
    }

    if (!searchMode.entry) {
      searchMode.entry = "oneoff";
    }

    // A rebuild replaces the one-off buttons, so one found before it runs is
    // detached by the time it would be clicked. Resolve the button after the
    // rebuild settles and confirm it is still in the document.
    let oneOff;
    await lazy.TestUtils.waitForCondition(() => {
      if (oneOffs._rebuilding) {
        return false;
      }
      oneOff = oneOffs
        .getSelectableButtons(true)
        .find(o =>
          searchMode.engineName
            ? o.engine.name == searchMode.engineName
            : o.source == searchMode.source
        );
      return oneOff?.isConnected;
    }, "Waiting for a connected one-off button for the search mode");
    this.Assert.ok(oneOff, "Found one-off button for search mode");
    this.EventUtils.synthesizeMouseAtCenter(oneOff, {}, window);
    await this.promiseSearchComplete(window);
    this.Assert.ok(this.isPopupOpen(window), "Urlbar view is still open.");
    await this.assertSearchMode(window, searchMode);
  }

  /**
   * Removes the scheme from an url according to user prefs.
   *
   * @param {string} url
   *  The url that is supposed to be trimmed.
   * @param {object} [options]
   *  Options for the trimming.
   * @param {boolean} [options.removeSingleTrailingSlash]
   *    Remove trailing slash, when trimming enabled.
   * @returns {string}
   *  The sanitized URL.
   */
  trimURL(url, { removeSingleTrailingSlash = true } = {}) {
    if (!lazy.UrlbarPrefs.get("trimURLs")) {
      return url;
    }

    let sanitizedURL = url;
    if (removeSingleTrailingSlash) {
      sanitizedURL =
        lazy.BrowserUIUtils.removeSingleTrailingSlashFromURL(sanitizedURL);
    }

    // Also remove emphasis markers if present.
    if (lazy.UrlbarPrefs.getScotchBonnetPref("trimHttps")) {
      sanitizedURL = sanitizedURL.replace(/^<?https:\/\/>?/, "");
    } else {
      sanitizedURL = sanitizedURL.replace(/^<?http:\/\/>?/, "");
    }

    return sanitizedURL;
  }

  /**
   * Returns the trimmed protocol with slashes.
   *
   * @returns {string} The trimmed protocol including slashes. Returns an empty
   *                   string, when the protocol trimming is disabled.
   */
  getTrimmedProtocolWithSlashes() {
    if (Services.prefs.getBoolPref("browser.urlbar.trimURLs")) {
      return lazy.UrlbarPrefs.getScotchBonnetPref("trimHttps")
        ? "https://"
        : "http://"; // eslint-disable-line sdl/no-insecure-url
    }
    return "";
  }

  /**
   * Exits search mode. If neither `backspace` nor `clickClose` is given, we'll
   * default to backspacing. Can only be used if UrlbarTestUtils has been
   * initialized with init().
   *
   * @param {ChromeWindow} window
   *   The window to operate on.
   * @param {object} options
   *   Options object
   * @param {boolean} [options.backspace]
   *   Exits search mode by backspacing at the beginning of the search string.
   * @param {boolean} [options.clickClose]
   *   Exits search mode by clicking the close button on the search mode
   *   indicator.
   * @param {boolean} [options.waitForSearch]
   *   Whether the test should wait for a search after exiting search mode.
   *   Defaults to true.
   */
  async exitSearchMode(
    window,
    { backspace, clickClose, waitForSearch = true } = {}
  ) {
    let urlbar = this.#urlbar(window);
    if (!backspace && !clickClose) {
      backspace = true;
    }

    if (backspace) {
      urlbar.focus();
      let urlbarValue = urlbar.value;
      urlbar.selectionStart = urlbar.selectionEnd = 0;
      if (waitForSearch) {
        let searchPromise = this.promiseSearchComplete(window);
        this.EventUtils.synthesizeKey("KEY_Backspace", {}, window);
        await searchPromise;
      } else {
        this.EventUtils.synthesizeKey("KEY_Backspace", {}, window);
      }
      this.Assert.equal(
        urlbar.value,
        urlbarValue,
        "Urlbar value hasn't changed."
      );
      await this.assertSearchMode(window, null);
    } else if (clickClose) {
      // We need to hover the indicator to make the close button clickable in the
      // test.
      let indicator = urlbar.querySelector("#urlbar-search-mode-indicator");
      this.EventUtils.synthesizeMouseAtCenter(
        indicator,
        { type: "mouseover" },
        window
      );
      let closeButton = urlbar.querySelector(
        "#urlbar-search-mode-indicator-close"
      );
      if (waitForSearch) {
        let searchPromise = this.promiseSearchComplete(window);
        this.EventUtils.synthesizeMouseAtCenter(closeButton, {}, window);
        await searchPromise;
      } else {
        this.EventUtils.synthesizeMouseAtCenter(closeButton, {}, window);
      }
      await this.assertSearchMode(window, null);
    }
  }

  /**
   * Returns the userContextId (container id) for the last search.
   *
   * @param {ChromeWindow} win The browser window
   * @returns {Promise<number>}
   *   resolved when fetching is complete. Its value is a userContextId
   */
  async promiseUserContextId(win) {
    const defaultId = Ci.nsIScriptSecurityManager.DEFAULT_USER_CONTEXT_ID;
    let context = await this.#urlbar(win).lastQueryContextPromise;
    return context.userContextId || defaultId;
  }

  /**
   * Dispatches an input event to the input field.
   *
   * @param {ChromeWindow} win The browser window
   */
  fireInputEvent(win) {
    // Set event.data to the last character in the input, for a couple of
    // reasons: It simulates the user typing, and it's necessary for autofill.
    let event = new win.InputEvent("input", {
      data: this.#urlbar(win).value[this.#urlbar(win).value.length - 1] || null,
    });
    this.#urlbar(win).inputField.dispatchEvent(event);
  }

  /**
   * Returns a new mock controller.  This is useful for xpcshell tests.
   *
   * Mirrors production: the returned controller is a `UrlbarChildController`
   * (which owns listener registration and dispatch) wrapping a
   * `UrlbarParentController` reached through a stubbed Urlbar actor. The
   * underlying parent is exposed as `controller.parentController` for tests
   * that need it (e.g. to assert it's the controller passed to the providers
   * manager).
   *
   * @param {object} options Additional options to pass to the
   *        UrlbarParentController constructor.
   * @returns {UrlbarChildController} A new controller.
   */
  mockChildController(options = {}) {
    let sapName = options.sapName || "urlbar";
    // Ensure a sapName is defined, as otherwise we'd not get the same
    // ProvidersManager instance across tests.
    if (options.input && !options.input.sapName) {
      Object.defineProperty(options.input, "sapName", {
        get() {
          return sapName;
        },
        configurable: true,
      });
    }
    let parentOptions = Object.assign(
      {
        input: {
          isPrivate: false,
          get sapName() {
            return sapName;
          },
          getSearchSource() {
            return "dummy-search-source";
          },
          browserWindow: {
            location: {
              href: AppConstants.BROWSER_CHROME_URL,
            },
          },
        },
      },
      options
    );
    // The child controller arms the event bufferer when a query starts; a real
    // input always has one, so give the mock's input a no-op stand-in. Set here
    // after the merge, since a caller-supplied `input` replaces the default one.
    parentOptions.input.eventBufferer = { queryStarting() {} };
    // The parent controller resolves the browser window from its actor (for the
    // SAP window facts telemetry reads). Mock a minimal one representing a
    // non-blank, non-extension page, exposed on the stubbed actor.
    let browserWindow = {
      closed: false,
      isBlankPageURL: () => false,
      gBrowser: { currentURI: Services.io.newURI("https://example.com/") },
    };
    // Stub the actor so the child controller builds a direct-path parent
    // controller (the child owns construction; the actor only resolves the
    // chrome window). It is exposed as `controller.parentController`.
    parentOptions.input.browserWindow.windowGlobalChild = {
      parentActor: {
        getActor: () => ({
          browsingContext: { topChromeWindow: browserWindow },
        }),
      },
    };
    // A provided `manager` stands in for the per-sap `ProvidersManager` the
    // child-built parent controller resolves at construction. Swap it in for the
    // duration of construction so the controller adopts it without touching the
    // real per-sap instance (and its search-service init).
    let originalGetInstanceForSap = lazy.ProvidersManager.getInstanceForSap;
    if (parentOptions.manager) {
      lazy.ProvidersManager.getInstanceForSap = () => parentOptions.manager;
    }
    try {
      let controller = new lazy.UrlbarChildController({
        input: parentOptions.input,
      });
      // A query waits for the engine store, which this fixture never populates:
      // the stubbed actor has nothing to service the request with. Mark it ready
      // so the mock dispatches queries the way a real controller does once its
      // store is up. Tests that need engines populate it themselves.
      controller.engineStore.initialized = true;
      return controller;
    } finally {
      lazy.ProvidersManager.getInstanceForSap = originalGetInstanceForSap;
    }
  }

  /**
   * Initializes some external components used by the urlbar.  This is necessary
   * in xpcshell tests but not in browser tests.
   */
  async initXPCShellDependencies() {
    // The FormHistoryStartup component must be initialized since urlbar uses
    // form history.
    Cc["@mozilla.org/satchel/form-history-startup;1"]
      .getService(Ci.nsIObserver)
      .observe(null, "profile-after-change", null);
  }

  /**
   * Enrolls in a mock Nimbus experiment or rollout.
   *
   * @param {?object} value
   *   Define any desired Nimbus variables in this object.
   * @param {?object} options
   * @param {?string} options.featureId
   *   The name of the Nimbus feature.
   * @param {?boolean} options.isRollout
   *   True to use a rollout, false to use an experiment.
   * @param {?string} options.slug
   *   The experiment/rollout name. `NimbusTestUtils` will generate a name if
   *   this isn't specified.
   * @param {?string} options.branch
   *   The experiment/rollout branch to enroll in. `NimbusTestUtils` will
   *   generate a branch if this isn't specified.
   * @returns {Function}
   *   A cleanup function that should be called to unenroll and remove the
   *   experiment/rollout.
   */
  async initNimbusFeature(
    value = {},
    {
      featureId = "urlbar",
      isRollout = true,
      slug = undefined,
      branchSlug = undefined,
    } = {}
  ) {
    this.info("initNimbusFeature awaiting ExperimentAPI.init");
    const initializedExperimentAPI = await lazy.ExperimentAPI.init();

    this.info("initNimbusFeature awaiting ExperimentAPI.ready");
    await lazy.ExperimentAPI.ready();

    this.info(
      `initNimbusFeature awaiting NimbusTestUtils.enrollWithFeatureConfig`
    );
    const doExperimentCleanup =
      await lazy.NimbusTestUtils.enrollWithFeatureConfig(
        {
          value,
          featureId: lazy.NimbusFeatures[featureId].featureId,
        },
        {
          branchSlug,
          isRollout,
          slug,
        }
      );

    this.info("initNimbusFeature done");

    const cleanup = async () => {
      await doExperimentCleanup();
      if (initializedExperimentAPI) {
        // Only reset if we're in an xpcshell-test and actually initialized the
        // ExperimentAPI.
        lazy.ExperimentAPI._resetForTests();
      }
    };

    this.registerCleanupFunction?.(async () => {
      // If `cleanup()` has already been called (i.e., by the caller), it will
      // throw an error here.
      try {
        await cleanup();
      } catch (error) {}
    });

    return cleanup;
  }

  /**
   * Simulate that user clicks moz-urlbar and inputs text into it.
   *
   * @param {ChromeWindow} win
   *   The browser window containing target moz-urlbar.
   * @param {string} text
   *   The text to be input.
   */
  async inputIntoURLBar(win, text) {
    if (this.#urlbar(win).focused) {
      this.#urlbar(win).select();
    } else {
      this.EventUtils.synthesizeMouseAtCenter(
        this.#urlbar(win).inputField,
        {},
        win
      );
      await lazy.TestUtils.waitForCondition(() => this.#urlbar(win).focused);
    }
    if (text.length > 1) {
      // Set most of the string directly instead of going through sendString,
      // so that we don't make life unnecessarily hard for consumers by
      // possibly starting multiple searches.
      this.#urlbar(win).setValue(text.substr(0, text.length - 1));
    }
    this.EventUtils.sendString(text.substr(-1, 1), win);
  }

  /**
   * Checks the urlbar value fomatting for a given URL.
   *
   * @param {ChromeWindow} win
   *   The input in this window will be tested.
   * @param {string} urlFormatString
   *   The URL to test. The parts the are expected to be de-emphasized should be
   *   wrapped in "<" and ">" chars.
   * @param {object} [options]
   *   Options object.
   * @param {string} [options.clobberedURLString]
   *      Normally the URL is de-emphasized in-place, thus it's enough to pass
   *      urlString. In some cases however the formatter may decide to replace
   *      the URL with a fixed one, because it can't properly guess a host. In
   *      that case clobberedURLString is the expected de-emphasized value. The
   *      parts the are expected to be de-emphasized should be wrapped in "<"
   *      and ">" chars.
   * @param {string} [options.additionalMsg]
   *   Additional message to use for Assert.equal.
   * @param {number} [options.selectionType]
   *   The selectionType for which the input should be checked.
   */
  async checkFormatting(
    win,
    urlFormatString,
    {
      clobberedURLString = null,
      additionalMsg = null,
      selectionType = Ci.nsISelectionController.SELECTION_URLSECONDARY,
    } = {}
  ) {
    await new Promise(resolve => win.requestAnimationFrame(resolve));
    // `inputField` is waived because the input is and a waiver is transitive,
    // so it hides `editor` along with every other ChromeOnly member.
    let editor = Cu.unwaiveXrays(this.#urlbar(win).inputField).editor;
    let selectionController = editor.selectionController;
    let selection = selectionController.getSelection(selectionType);
    let value = editor.rootElement.textContent;
    let result = "";
    for (let i = 0; i < selection.rangeCount; i++) {
      let range = selection.getRangeAt(i).toString();
      let pos = value.indexOf(range);
      result += value.substring(0, pos) + "<" + range + ">";
      value = value.substring(pos + range.length);
    }
    result += value;
    this.Assert.equal(
      result,
      clobberedURLString || urlFormatString,
      "Correct part of the URL is de-emphasized" +
        (additionalMsg ? ` (${additionalMsg})` : "")
    );
  }

  /**
   * @param {ChromeWindow} win
   *   The search mode switcher's window.
   * @returns {PanelList}
   *   The search mode switcher popup.
   */
  searchModeSwitcherPopup(win) {
    return this.#urlbar(win).querySelector(".searchmode-switcher-panel-list");
  }

  /**
   * Opens the search mode switcher and returns the popup.
   *
   * @param {ChromeWindow} win
   *   The search mode switcher's window.
   * @param {?Function} [openFn]
   * Function to be used to open the popup. If not supplied,
   * it will default to a opening the popup directly.
   * @returns {Promise<PanelList>}
   *   The search mode switcher popup.
   */
  async openSearchModeSwitcher(win, openFn = null) {
    let popup = this.searchModeSwitcherPopup(win);
    let button = this.#urlbar(win).querySelector(".searchmode-switcher");
    this.Assert.ok(this.#isVisible(button));
    await this.EventUtils.promiseElementReadyForUserInput(button, win);

    let promisePanelOpen = this.#waitForEvent(popup, "shown");
    let rebuildPromise = this.#waitForEvent(popup, "rebuild");
    if (openFn) {
      await openFn();
    } else {
      button.focus();
      await lazy.TestUtils.waitForCondition(
        () => !button.hasAttribute("aria-hidden")
      );
      button.click();
    }
    await Promise.all([promisePanelOpen, rebuildPromise]);
    // Opening the switcher closes the view, which collapses rather than
    // vanishing, so a caller looking at the view straight after this would
    // find it still painted.
    await this.promiseViewSettled(win);

    return popup;
  }

  /**
   * @param {ChromeWindow} win
   *   The search mode switcher's window.
   * @returns {Promise<void>}
   *   Resolved when the search mode switcher popup is hidden.
   */
  searchModeSwitcherPopupClosed(win) {
    return this.#waitForEvent(this.searchModeSwitcherPopup(win), "hidden");
  }

  /**
   * @param {ChromeWindow} win
   *   The search mode switcher's window.
   * @param {string} selector
   *   A CSS selector for the panel-item that should be activated.
   * @returns {Promise<void>}
   *   Resolved when the search mode switcher popup is hidden.
   */
  async activateSearchModeSwitcherItem(win, selector) {
    this.info("Opening search mode switcher.");
    let panelList = await this.openSearchModeSwitcher(win);
    let panelItem = /**@type {PanelItem}*/ (panelList.querySelector(selector));
    if (!panelItem || panelItem.localName != "panel-item") {
      throw new Error("No matches for selector");
    }
    this.info("Clicking panel-item.");
    let popupHidden = this.searchModeSwitcherPopupClosed(win);
    panelItem.click();
    await popupHidden;
    this.info("Search mode switcher closed.");
  }

  /**
   * Gets the icon url of the search mode switcher icon.
   *
   * @param {ChromeWindow} win
   * @returns {?string}
   */
  getSearchModeSwitcherIcon(win) {
    let searchModeSwitcherButton = this.#urlbar(win).querySelector(
      ".searchmode-switcher"
    );
    return searchModeSwitcherButton.getAttribute("iconsrc");
  }

  /**
   * Reads the image behind an icon URL, so that icons can be compared by what
   * they show rather than by how they are addressed.
   *
   * @param {?string} url
   * @returns {Promise<?string>}
   *   The image's bytes, or null if there is no URL or it couldn't be read.
   */
  async #readIconImage(url) {
    if (!url) {
      return null;
    }
    try {
      let buffer = await (await fetch(url)).arrayBuffer();
      return new Uint8Array(buffer).join();
    } catch {
      return null;
    }
  }

  /**
   * Whether the search mode switcher is showing the given icon. Its iconsrc can
   * be a different string for the same image: over the message path an icon's
   * bytes cross the actor boundary and are addressed anew on the content side.
   *
   * @param {Window} win
   * @param {?string} expected
   *   The URL of the expected image.
   * @returns {Promise<boolean>}
   */
  async searchModeSwitcherIconIs(win, expected) {
    let actual = this.getSearchModeSwitcherIcon(win);
    if (actual == expected) {
      return true;
    }
    let image = await this.#readIconImage(actual);
    return !!image && image == (await this.#readIconImage(expected));
  }

  /**
   * Asserts that the search mode switcher is showing the given icon.
   * See searchModeSwitcherIconIs.
   *
   * @param {Window} win
   * @param {?string} expected
   * @param {string} message
   */
  async assertSearchModeSwitcherIcon(win, expected, message) {
    let matches = await this.searchModeSwitcherIconIs(win, expected);
    this.Assert?.ok(
      matches,
      `${message} (showing ${this.getSearchModeSwitcherIcon(win)})`
    );
  }

  async openTrustPanel(win) {
    let btn = win.document.getElementById("trust-icon");
    if (!btn.checkVisibility()) {
      btn = win.document.getElementById("identity-icon-box");
    }
    let popupShown = this.#waitForEvent(win.document, "popupshown");
    this.EventUtils.synthesizeMouseAtCenter(btn, {}, win);
    await popupShown;
  }

  async openTrustPanelSubview(win, viewId) {
    let view = win.document.getElementById(viewId);
    let shown = this.#waitForEvent(view, "ViewShown");
    this.EventUtils.synthesizeMouseAtCenter(
      win.document.getElementById("trustpanel-popup-connection"),
      {},
      win
    );
    await shown;
  }

  async closeTrustPanel(win) {
    let popupHidden = this.#waitForEvent(win.document, "popuphidden");
    this.EventUtils.synthesizeKey("VK_ESCAPE", {}, win);
    await popupHidden;
  }

  async selectMenuItem(menupopup, targetSelector) {
    let target = menupopup.querySelector(targetSelector);
    let selected;
    for (let i = 0; i < menupopup.children.length; i++) {
      this.EventUtils.synthesizeKey(
        "KEY_ArrowDown",
        {},
        menupopup.documentGlobal
      );
      await lazy.TestUtils.waitForCondition(() => {
        let current = menupopup.querySelector("[_moz-menuactive]");
        if (selected != current) {
          selected = current;
          return true;
        }
        return false;
      });
      if (selected == target) {
        break;
      }
    }
  }

  /**
   * Selects the urlbar input and pastes the string into it.
   *
   * @param {string} str
   *   The string to paste.
   * @param {ChromeWindow} win
   */
  async selectAndPaste(str, win) {
    await this.SimpleTest.promiseClipboardChange(str, () => {
      lazy.clipboardHelper.copyString(str);
    });
    this.#urlbar(win).select();
    win.document.commandDispatcher
      .getControllerForCommand("cmd_paste")
      .doCommand("cmd_paste");
  }

  /**
   * Simulates selecting by dragging within the urlbar input.
   *
   * @param {number} fromX
   * @param {number} toX
   * @param {ChromeWindow} win
   * @returns {Promise<Event>}
   *   Resolves to the mouseup event.
   */
  selectWithMouseDrag(fromX, toX, win) {
    let target = this.#urlbar(win).inputField;
    let rect = target.getBoundingClientRect();
    let promise = this.#waitForEvent(target, "mouseup");
    this.EventUtils.synthesizeMouse(
      target,
      fromX,
      rect.height / 2,
      { type: "mousemove" },
      win
    );
    this.EventUtils.synthesizeMouse(
      target,
      fromX,
      rect.height / 2,
      { type: "mousedown" },
      win
    );
    this.EventUtils.synthesizeMouse(
      target,
      toX,
      rect.height / 2,
      { type: "mousemove" },
      win
    );
    this.EventUtils.synthesizeMouse(
      target,
      toX,
      rect.height / 2,
      { type: "mouseup" },
      win
    );
    return promise;
  }

  /**
   * Simulates selecting by double-clicking within the urlbar input.
   *
   * @param {number} offsetX
   *   The x based location within the input field to double-click.
   * @param {ChromeWindow} win
   * @returns {Promise<Event>}
   *   Resolves to the dblclick event.
   */
  selectWithDoubleClick(offsetX, win) {
    let target = this.#urlbar(win).inputField;
    let rect = target.getBoundingClientRect();
    let promise = this.#waitForEvent(target, "dblclick");
    this.EventUtils.synthesizeMouse(
      target,
      offsetX,
      rect.height / 2,
      { clickCount: 1 },
      win
    );
    this.EventUtils.synthesizeMouse(
      target,
      offsetX,
      rect.height / 2,
      { clickCount: 2 },
      win
    );
    return promise;
  }

  /**
   * Returns the `UrlbarShared` instance the urlbar UI in the given window uses.
   * `UrlbarShared` is a content module, so each realm that imports it gets its
   * own copy; the system-realm copy this module imports is not the one
   * `UrlbarInput` and `UrlbarView` call into.
   *
   * @param {ChromeWindow} win
   * @returns {typeof UrlbarShared}
   */
  getUrlbarShared(win) {
    return win.ChromeUtils.importESModule(
      "chrome://browser/content/urlbar/UrlbarShared.mjs",
      { global: "current" }
    ).UrlbarShared;
  }

  /**
   * Returns whether the given separator element is visible. Currently only
   * tested with `.urlbarView-title-separator`. Please update it if you need to!
   *
   * @param {Element} separatorElement
   * @returns {boolean}
   */
  isSeparatorVisible(separatorElement) {
    let before = separatorElement.documentGlobal.getComputedStyle(
      separatorElement,
      "::before"
    );
    if (!before) {
      throw new Error("Separator does not have ::before as expected!");
    }
    switch (before.content) {
      case '"•" / "—"':
        return true;
      case '"" / "—"':
        return false;
    }
    throw new Error("Separator ::before has unexpected content!");
  }

  /**
   * Stubs `UrlbarShared.zonedDateTimeISO()`. Helpful for tests that use
   * `UrlbarShared.formatDate()`.
   *
   * Browser tests should call this again with a falsey value during cleanup to
   * remove the stub.
   *
   * @param {?string} nowStr
   *   A string that will be passed to `Temporal.ZonedDateTime.from()`. It should
   *   include a time zone offset. e.g.: "2025-05-11T00:00:00-07:00[-07:00]"
   *   A falsey value removes the stub.
   * @returns {typeof Temporal.ZonedDateTime}
   *   The fake "now" date as a `ZonedDateTime`.
   */
  stubNowZonedDateTime(nowStr) {
    if (!nowStr) {
      this.#zonedDateTimeISOStub?.restore();
      this.#zonedDateTimeISOStub = null;
      return null;
    }

    if (!this.#zonedDateTimeISOStub) {
      this.#zonedDateTimeISOStub = lazy.sinon.stub(
        UrlbarShared,
        "zonedDateTimeISO"
      );
    }

    let global = Cu.getGlobalForObject(UrlbarShared);
    let zonedNow = global.Temporal.ZonedDateTime.from(nowStr);
    this.#zonedDateTimeISOStub.returns(zonedNow);

    return zonedNow;
  }

  /**
   * Stubs `UrlbarShared.locale()`. Helpful for tests that check formatted dates
   * and times, which otherwise depend on the OS regional settings.
   *
   * Browser tests should call this again with a falsey value during cleanup to
   * remove the stub.
   *
   * @param {?string} locale
   *   The locale to use, e.g. "en-US". A falsey value removes the stub.
   */
  stubLocale(locale) {
    if (!locale) {
      this.#localeStub?.restore();
      this.#localeStub = null;
      return;
    }

    if (!this.#localeStub) {
      this.#localeStub = lazy.sinon.stub(UrlbarShared, "locale");
    }
    this.#localeStub.returns(locale);
  }

  /**
   * Stubs `UrlbarShared._firstDayOfWeek()`. Helpful for tests that use
   * `UrlbarShared.formatDate()`.
   *
   * Browser tests should call this again with a falsey value during cleanup to
   * remove the stub.
   *
   * @param {?number} firstDay
   *   A valid day integer from 1 to 7 inclusive. 1 is Monday, 7 is Sunday. A
   *   falsey value removes the stub.
   */
  stubFirstDayOfWeek(firstDay) {
    if (!firstDay) {
      this.#firstDayOfWeekStub?.restore();
      this.#firstDayOfWeekStub = null;
      return;
    }

    if (!this.#firstDayOfWeekStub) {
      this.#firstDayOfWeekStub = lazy.sinon.stub(
        UrlbarShared,
        "_firstDayOfWeek"
      );
    }
    this.#firstDayOfWeekStub.returns(firstDay);
  }

  /**
   * Returns a `moz-remote-image` URL for the given http(s) URL. In the returned
   * URL, only the `url` search param will be set. Designed to be used with
   * `checkImageUrl()`.
   *
   * @param {?string} httpUrl
   *   A bare http(s) (or other remote) URL.
   * @returns {string}
   *   A `moz-remote-image` URL with the `url` search param set, or `httpUrl`
   *   itself if it's falsey.
   */
  makeMozRemoteImageUrl(httpUrl) {
    if (!httpUrl) {
      return httpUrl;
    }
    let url = new URL("moz-remote-image://");
    url.searchParams.set("url", httpUrl);
    return url.toString();
  }

  /**
   * Asserts that two image/icon URLs are equivalent, taking into account
   * `moz-remote-image` URLs. This function considers two `moz-remote-image`
   * URLs equivalent if their `url` search params are equal.
   *
   * This function also asserts that the given actual URL is not an http(s) URL
   * since remote images should never be decoded in the main process.
   *
   * @param {string} actualUrl
   *   The actual URL being checked. Can be `moz-remote-image`, `chrome`,
   *   `data`, etc. This function will assert that this is not an http(s) URL.
   * @param {string} expectedUrl
   *   The expected URL. If the actual URL is expected to be a
   *   `moz-remote-image` URL, the expected URL must also be a
   *   `moz-remote-image`, but only their `url` search params are compared.
   * @param {string} message
   *   An optional message that will be logged at the start.
   */
  checkImageUrl(actualUrl, expectedUrl, message = "") {
    this.info("Checking image URLs");
    if (message) {
      this.info(message);
    }

    this.info("Actual:   " + JSON.stringify(actualUrl));
    this.info("Expected: " + JSON.stringify(expectedUrl));

    this.Assert.ok(
      !actualUrl.startsWith("http"),
      "Image URLs should never use http(s) (use moz-remote-image instead)"
    );

    if (
      !actualUrl.startsWith("moz-remote-image") ||
      !expectedUrl.startsWith("moz-remote-image")
    ) {
      this.Assert.equal(
        actualUrl,
        expectedUrl,
        "One or both of the image URLs are not moz-remote-image, so they should simply be equal"
      );
      return;
    }

    let actualMozRemoteUrl = new URL(actualUrl);
    let expectedMozRemoteUrl = new URL(expectedUrl);
    this.Assert.equal(
      actualMozRemoteUrl.searchParams.get("url"),
      expectedMozRemoteUrl.searchParams.get("url"),
      "The inner URLs of the moz-remote-image URLs should match"
    );
  }

  #firstDayOfWeekStub;
  #localeStub;
  #urlbar;
  #zonedDateTimeISOStub;
}

UrlbarInputBaseTestUtils.prototype.formHistory = {
  /**
   * Adds values to the urlbar's form history.
   *
   * @param {Array} values
   *   The form history entries to remove.
   * @returns {Promise} resolved once the operation is complete.
   */
  add(values = []) {
    return lazy.FormHistoryTestUtils.add(
      lazy.DEFAULT_FORM_HISTORY_PARAM,
      values
    );
  },

  /**
   * Removes values from the urlbar's form history.  If you want to remove all
   * history, use clearFormHistory.
   *
   * @param {Array} values
   *   The form history entries to remove.
   * @returns {Promise} resolved once the operation is complete.
   */
  remove(values = []) {
    return lazy.FormHistoryTestUtils.remove(
      lazy.DEFAULT_FORM_HISTORY_PARAM,
      values
    );
  },

  /**
   * Removes all values from the urlbar's form history.  If you want to remove
   * individual values, use removeFormHistory.
   *
   * @returns {Promise} resolved once the operation is complete.
   */
  clear() {
    return lazy.FormHistoryTestUtils.clear(lazy.DEFAULT_FORM_HISTORY_PARAM);
  },

  /**
   * Searches the urlbar's form history.
   *
   * @param {object} criteria
   *   Criteria to narrow the search.  See FormHistory.search.
   * @returns {Promise}
   *   A promise resolved with an array of found form history entries.
   */
  search(criteria = {}) {
    return lazy.FormHistoryTestUtils.search(
      lazy.DEFAULT_FORM_HISTORY_PARAM,
      criteria
    );
  },

  /**
   * Returns a promise that's resolved on the next form history change.
   *
   * @param {string} change
   *   Null to listen for any change, or one of: add, remove, update
   * @returns {Promise}
   *   Resolved on the next specified form history change.
   */
  promiseChanged(change = null) {
    return lazy.TestUtils.topicObserved(
      "satchel-storage-changed",
      (subject, data) => !change || data == "formhistory-" + change
    );
  },
};

/**
 * A test provider.  If you need a test provider whose behavior is different
 * from this, then consider modifying the implementation below if you think the
 * new behavior would be useful for other tests.  Otherwise, you can create a
 * new TestProvider instance and then override its methods.
 */
class TestProvider extends UrlbarProvider {
  /**
   * Constructor.
   *
   * @param {object} options
   *   Constructor options
   * @param {Array} [options.results]
   *   An array of UrlbarResult objects that will be the provider's results.
   * @param {string} [options.name]
   *   The provider's name.  Provider names should be unique.
   * @param {Values<typeof UrlbarShared.PROVIDER_TYPE>} [options.type]
   *   The provider's type.
   * @param {number} [options.priority]
   *   The provider's priority.  Built-in providers have a priority of zero.
   * @param {number} [options.addTimeout]
   *   If non-zero, each result will be added on this timeout.  If zero, all
   *   results will be added immediately and synchronously.
   *   If there's no results, the query will be completed after this timeout.
   * @param {Function} [options.getViewTemplate]
   *   If given, override the UrlbarProvider.getViewTemplate().
   * @param {Function} [options.getViewUpdate]
   *   If given, override the UrlbarProvider.getViewUpdate().
   * @param {Function} [options.onCancel]
   *   If given, a function that will be called when the provider's cancelQuery
   *   method is called.
   * @param {Function} [options.onSelection]
   *   If given, a function that will be called when
   *   {@link UrlbarView.#selectElement} method is called.
   * @param {Function} [options.onEngagement]
   *   If given, a function that will be called when engagement.
   * @param {Function} [options.onAbandonment]
   *   If given, a function that will be called when abandonment.
   * @param {Function} [options.onImpression]
   *   If given, a function that will be called when an engagement or
   *   abandonment has occured.
   * @param {Function} [options.onSearchSessionEnd]
   *   If given, a function that will be called when a search session
   *   concludes.
   * @param {Function} [options.delayResultsPromise]
   *   If given, we'll await on this before returning results.
   */
  constructor({
    results = [],
    name = "TestProvider" + Services.uuid.generateUUID(),
    type = UrlbarShared.PROVIDER_TYPE.PROFILE,
    priority = 0,
    addTimeout = 0,
    getViewTemplate = null,
    getViewUpdate = null,
    onCancel = null,
    onSelection = null,
    onEngagement = null,
    onAbandonment = null,
    onImpression = null,
    onSearchSessionEnd = null,
    delayResultsPromise = null,
  } = {}) {
    if (delayResultsPromise && addTimeout) {
      throw new Error(
        "Can't provide both `addTimeout` and `delayResultsPromise`"
      );
    }
    super();
    this.results = results;
    this.priority = priority;
    this.addTimeout = addTimeout;
    this.delayResultsPromise = delayResultsPromise;
    this._name = name;
    this._type = type;
    this._onCancel = onCancel;
    this._onSelection = onSelection;

    // As this has been a common source of mistakes, auto-upgrade the provider
    // type to heuristic if any result is heuristic.
    if (!type && this.results?.some(r => r.heuristic)) {
      this._type = UrlbarShared.PROVIDER_TYPE.HEURISTIC;
    }

    if (getViewTemplate) {
      this.getViewTemplate = getViewTemplate.bind(this);
    }

    if (getViewUpdate) {
      this.getViewUpdate = getViewUpdate.bind(this);
    }

    if (onEngagement) {
      this.onEngagement = onEngagement.bind(this);
    }

    if (onAbandonment) {
      this.onAbandonment = onAbandonment.bind(this);
    }

    if (onImpression) {
      this.onImpression = onAbandonment.bind(this);
    }

    if (onSearchSessionEnd) {
      this.onSearchSessionEnd = onSearchSessionEnd.bind(this);
    }
  }

  get name() {
    return this._name;
  }

  get type() {
    return this._type;
  }

  getPriority(_context) {
    return this.priority;
  }

  async isActive(_context) {
    return true;
  }

  async startQuery(context, addCallback) {
    if (!this.results.length && this.addTimeout) {
      await new Promise(resolve => lazy.setTimeout(resolve, this.addTimeout));
    }
    if (this.delayResultsPromise) {
      await this.delayResultsPromise;
    }
    for (let result of this.results) {
      if (!this.addTimeout) {
        addCallback(this, result);
      } else {
        await new Promise(resolve => {
          lazy.setTimeout(() => {
            addCallback(this, result);
            resolve();
          }, this.addTimeout);
        });
      }
    }
  }

  cancelQuery(_context) {
    this._onCancel?.();
  }

  onSelection(result) {
    this._onSelection?.(result);
  }
}

UrlbarInputBaseTestUtils.prototype.TestProvider = TestProvider;

export var UrlbarTestUtils = new UrlbarInputBaseTestUtils(
  window => window.gURLBar
);
export var SearchbarTestUtils = new UrlbarInputBaseTestUtils(window =>
  window.document.getElementById("searchbar-new")
);
