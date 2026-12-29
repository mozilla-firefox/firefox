/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { UrlbarInputBase } from "chrome://browser/content/urlbar/UrlbarInputBase.mjs";
import {
  createEditor,
  getAgentCommandId,
  isAgentCommand,
} from "chrome://browser/content/urlbar/SmartbarInputUtils.mjs";
import { UrlbarShared } from "chrome://browser/content/urlbar/UrlbarShared.mjs";
import { UrlbarContentUtils } from "chrome://browser/content/urlbar/UrlbarContentUtils.mjs";
import UrlbarPrefs from "chrome://browser/content/urlbar/UrlbarContentPrefs.mjs";
import {
  CONTEXT_MENTION_TYPE,
  getContextMentionKey,
} from "chrome://browser/content/urlbar/SmartbarMentionUtils.mjs";

/**
 * @import {ContextMentionType} from "chrome://browser/content/urlbar/SmartbarMentionUtils.mjs"
 * @import {TabGroupColor} from "chrome://browser/content/tabbrowser/tabgroup.mjs"
 */

// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/smartwindow-smartbar-glow.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/smartwindow-chip.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/input-cta.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/input-model-select.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/memories-icon-button.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/context-icon-button.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/smartwindow-panel-list.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/website-chip-container.mjs";

const { XPCOMUtils } = ChromeUtils.importESModule(
  "resource://gre/modules/XPCOMUtils.sys.mjs"
);

/**
 * @import { SearchEngine } from "moz-src:///toolkit/components/search/SearchEngine.sys.mjs"
 * @import { PartialSearchEngine } from "chrome://browser/content/urlbar/SearchEngineStore.mjs"
 * @import { SmartbarAction } from "moz-src:///browser/components/aiwindow/ui/components/input-cta/input-cta.mjs"
 * @import { WebsiteChipContainer } from "chrome://browser/content/aiwindow/components/website-chip-container.mjs"
 * @import { AIWindow } from "moz-src:///browser/components/aiwindow/ui/components/ai-window/ai-window.mjs"
 * @import { SmartwindowSmartbarGlow } from "moz-src:///browser/components/aiwindow/ui/components/smartwindow-smartbar-glow/smartwindow-smartbar-glow.mjs"
 * @import { WindowMode, SearchMode, SearchModeInput } from "moz-src:///browser/components/urlbar/content/UrlbarInputBase.mjs"
 */

/**
 * @typedef {"fullpage" | "sidebar" | "urlbar"} SapLocation
 */

const lazy = XPCOMUtils.declareLazy({
  BrowserUIUtils: "resource:///modules/BrowserUIUtils.sys.mjs",
  ReaderMode: "moz-src:///toolkit/components/reader/ReaderMode.sys.mjs",
  SmartbarInputController:
    "chrome://browser/content/urlbar/SmartbarInputController.mjs",
  UrlbarQueryContext: "chrome://browser/content/urlbar/UrlbarQueryContext.mjs",
  UrlbarProviderHeuristicFallback:
    "moz-src:///browser/components/urlbar/UrlbarProviderHeuristicFallback.sys.mjs",
  getCurrentTabUrl:
    "moz-src:///browser/components/aiwindow/ui/modules/ChatUtils.sys.mjs",
});

const logger = () => UrlbarShared.getLogger({ prefix: "SmartbarInput" });

const UNLIMITED_MAX_RESULTS = 99;
const MAX_INPUT_LENGTH = 32000;

// Default Smartbar action before the user types or picks one. The live guess
// changes with intent detection.
const DEFAULT_SMARTBAR_ACTION = "chat";

let getBoundsWithoutFlushing = element =>
  element.documentGlobal.windowUtils.getBoundsWithoutFlushing(element);
let px = number => number.toFixed(2) + "px";

/**
 * A tab used as chat context.
 *
 * @typedef {object} ContextWebsiteTab
 * @property {Exclude<ContextMentionType, "tabGroup">} type
 *   The source kind.
 * @property {string} url
 *   URL of the website.
 * @property {string} label
 *   Label shown in the chip.
 * @property {string} [iconSrc]
 *   Icon URI. When missing or empty, falls back to the favicon from Places
 *   via `getIconForUrl`.
 * @property {boolean} [historyDeleted]
 *   Whether the URL has been removed from browsing history.
 * @property {string} [groupId]
 *   Id of the tab group the tab was expanded from.
 * @property {string} [groupLabel]
 *   Label of that tab group.
 */

/**
 * An open tab group used as chat context.
 *
 * @typedef {object} ContextTabGroup
 * @property {typeof CONTEXT_MENTION_TYPE.TAB_GROUP} type
 *   The source kind.
 * @property {string} groupId
 *   Id of the tab group.
 * @property {string} label
 *   Label of the tab group.
 * @property {TabGroupColor} [color]
 *   Unset once the group is closed.
 */

/** @typedef {ContextWebsiteTab | ContextTabGroup} ContextWebsite */

const MAX_CONTEXT_WEBSITES = 5;

/**
 * Implements the text input part of the smart bar UI.
 */
export class SmartbarInput extends UrlbarInputBase {
  static get #markup() {
    return `
      <html:smartwindow-smartbar-glow class="smartbar-glow"></html:smartwindow-smartbar-glow>
      <html:div class="urlbar-background"></html:div>
      <html:website-chip-container class="smartbar-context-chips-header" hidden="true"></html:website-chip-container>
      <html:div class="urlbar-input-container"
            pageproxystate="invalid">
        <html:moz-urlbar-slot name="remote-control-box" />

        <html:moz-button class="searchmode-switcher chromeclass-toolbar-additional"
                         type="muted"
                         iconsrc="chrome://global/skin/icons/search-glass.svg"
                         data-l10n-id="urlbar-searchmode-default2"
                         tabindex="-1"
                         role="presentation">
          <!-- This span has no purpose other than making the moz-button think
               it contains text even when searchmode-switcher-title is hidden. -->
          <html:span class="urlbar-visually-hidden" aria-hidden="true">a</html:span>
          <html:span class="searchmode-switcher-content">
            <html:img class="searchmode-switcher-dropmarker"
                      data-l10n-id="urlbar-searchmode-dropmarker2"
                      draggable="false" />
            <html:span class="searchmode-switcher-title" />
            <html:button class="searchmode-switcher-close toolbarbutton-icon close-button"
                         data-l10n-id="urlbar-searchmode-exit-button2"
                         tabindex="-1"
                         keyNav="false" />
          </html:span>
        </html:moz-button>
        <!-- In XUL windows, this will be wrapped in a panel with class="searchmode-switcher-panel". -->
        <html:panel-list class="searchmode-switcher-panel-list"
                         click-on-mouseup="">
          <html:span class="searchmode-switcher-panel-description" role="heading" />
${
  UrlbarPrefs.get("browser.nova.enabled")
    ? '<html:hr class="searchmode-switcher-panel-installed-engine-separator"/><html:hr class="searchmode-switcher-panel-footer-separator"/>'
    : '<html:hr/><html:hr class="searchmode-switcher-panel-installed-engine-separator searchmode-switcher-panel-footer-separator"/>'
}
        </html:panel-list>

        <html:moz-urlbar-slot name="site-info" />
        <html:div class="urlbar-input-box">
          <html:input id="urlbar-scheme"
                      required="required"/>
          <html:moz-multiline-editor id="urlbar-input"
                                     class="urlbar-input textbox-input"
                                     aria-controls="urlbar-results"
                                     role="combobox"
                                     aria-autocomplete="both"
                                     inputmode="search"
                                     preserveundohistory=""
                                     data-l10n-id="smartbar-placeholder"/>
        </html:div>
        <html:smartwindow-panel-list></html:smartwindow-panel-list>
        <html:moz-urlbar-slot name="revert-button" />
        <html:img class="urlbar-icon urlbar-go-button"
               role="button"
               keyNav="false"
               data-l10n-id="urlbar-go-button2"/>
        <html:moz-urlbar-slot name="page-actions" hidden="" />
      </html:div>
      <html:div class="urlbarView"
            context=""
            role="group">
        <html:div id="urlbar-results"
                  class="urlbarView-results"
                  role="listbox"/>
        <html:panel-list class="urlbarView-result-menu"></html:panel-list>
        <html:moz-urlbar-slot name="search-one-offs" />
      </html:div>
      <html:div class="smartbar-button-container">
        <html:context-icon-button></html:context-icon-button>
        <html:memories-icon-button></html:memories-icon-button>
        <html:input-model-select></html:input-model-select>
        <html:input-cta action=""></html:input-cta>
      </html:div>
    `;
  }

  /**
   * The cached fragment.
   *
   * @type {DocumentFragment=}
   */
  static #fragment;

  /** @type {DocumentFragment} */
  static get fragment() {
    if (!this.#fragment) {
      this.#fragment = window.MozXULElement.parseXULToFragment(this.#markup);
    }
    // @ts-ignore
    return document.importNode(this.#fragment, true);
  }

  get markupFragment() {
    return SmartbarInput.fragment;
  }

  #canOpenPopover = false;
  #popoverBlockerCount = 0;
  #popoverAnchorUpdateKey = {};

  /**
   * The container the popover anchors to, which also reserves the space the
   * bar leaves behind while it is in the top layer.
   *
   * @type {Element}
   */
  get #popoverAnchor() {
    return this.parentNode;
  }

  #scrollAnimationId = null;
  #smartbarAction = "";
  #smartbarActionPending = false;
  #smartbarActionLocked = false;
  #smartbarSearchEngineName = "";
  #detectedIntent = "";
  #smartbarAssistantIsGenerating = false;
  #smartbarEditor = null;
  #smartbarInputController = null;
  _permanentlySuppressStartQuery = false;
  _applyingAutofill = false;
  // Tracks IME composition.
  #compositionState = UrlbarShared.COMPOSITION.NONE;
  #compositionClosedPopup = false;
  #compositionHadText = false;

  #isSidebarMode = false;

  /** @type {?string} */
  #removedImplicitTabUrl = null;

  /**
   * @type {ContextWebsite[]}
   */
  #contextWebsites = [];

  /**
   * @type {?WebsiteChipContainer}
   */
  #websiteContextChipsContainer = null;

  sapInit() {
    this.#ensureSmartbarEditor();

    this._inputCta = this.querySelector("input-cta");
    this.smartbarAction = DEFAULT_SMARTBAR_ACTION;
    this._inputCta.addEventListener(
      "aiwindow-input-cta:on-action-change",
      this
    );
    this._inputCta.addEventListener("aiwindow-input-cta:on-action", this);
    this._inputCta.addEventListener("aiwindow-input-cta:on-stop", this);
    this._inputCta.addEventListener(
      "aiwindow-input-cta:on-search-engine-select",
      this
    );
    this._inputCta.addEventListener("shown", this);
    this.addEventListener("smartwindow-chip:remove", this);
    this.#findWebsiteContextChipsContainer();
    this.#updateContextChips();

    const smartbarGlow = /** @type {SmartwindowSmartbarGlow} */ (
      this.querySelector(".smartbar-glow")
    );
    smartbarGlow.referenceElement = this.querySelector(".urlbar-background");

    // Defer until after layout so listeners can safely interact with the
    // element. By then the controller exists too.
    window.requestAnimationFrame(() => {
      this.#updateCtaSearchEngineInfo();
      this.dispatchEvent(
        new CustomEvent("smartbar-initialized", { bubbles: true })
      );
    });
  }

  sapConnectedCallback() {
    // This listener handles the overflow scroll fade animation.
    this.view.panel.addEventListener("scroll", this);

    this.browserWindow.addEventListener("customizationstarting", this);
    this.browserWindow.addEventListener("aftercustomization", this);

    // The context chips show the titles and icons of tabs.
    this.browserWindow.gBrowser.tabContainer.addEventListener(
      "TabAttrModified",
      this
    );

    // Expanding requires a parent toolbar, and us not being read-only.
    this.#canOpenPopover = !!this.closest("toolbar");

    this.#updatePopoverAnchor();
  }

  sapDisconnectedCallback() {
    // This listener handles the overflow scroll fade animation.
    this.view.panel.removeEventListener("scroll", this);
    if (this.#scrollAnimationId) {
      window.cancelAnimationFrame(this.#scrollAnimationId);
      this.#scrollAnimationId = null;
    }

    this.browserWindow.removeEventListener("customizationstarting", this);
    this.browserWindow.removeEventListener("aftercustomization", this);

    this.browserWindow.gBrowser.tabContainer.removeEventListener(
      "TabAttrModified",
      this
    );
  }

  /**
   * The smartbar lives in a page inside the browser window, but it's the
   * browser window's key and mouse events it has to react to.
   *
   * @type {Window}
   */
  get eventWindow() {
    return this.browserWindow;
  }

  initContextMenuItems() {
    this.initPasteAndGo();
    this._initAutofillDismiss();
  }

  // A right-click inside the multiline editor's contenteditable lands in the
  // editor's shadow DOM, where the shared text context menu's listener doesn't
  // reach it. Open the menu explicitly at the cursor position.
  #initSmartbarContextMenu() {
    if (!window.EditContextMenu) {
      return;
    }
    this.inputField.addEventListener("contextmenu", event => {
      event.preventDefault();
      this.#initSmartbarContextMenuPaste();
      window.EditContextMenu.open(this.inputField, event, {
        anchor: event.button ? null : this.inputField,
      });
    });
  }

  #smartbarContextMenuPasteInitialized = false;

  // TODO(Bug 2047067): the multiline editor is a ProseMirror contenteditable.
  // The native cmd_paste command the text context menu dispatches does not
  // reliably reach it inside a shadow DOM on Windows, even though Ctrl+V works
  // (it fires a native paste event ProseMirror handles). Intercept the command
  // and route it through the editor directly. Remove this workaround once the
  // platform bug is fixed.
  #initSmartbarContextMenuPaste() {
    if (this.#smartbarContextMenuPasteInitialized) {
      return;
    }
    this.#smartbarContextMenuPasteInitialized = true;

    // The paste item carries command="cmd_paste", so activating it dispatches
    // the command event at the command element, not at the menu.
    this.ownerDocument
      .getElementById("cmd_paste")
      .addEventListener("command", event => {
        // The menu is shared, so only intercept opens on this input.
        if (window.EditContextMenu.input != this.inputField) {
          return;
        }
        this.#ensureSmartbarEditor();
        const editor = /** @type {any} */ (
          this.#smartbarInputController?.input
        );
        const dt = this.#readClipboardData();
        if (editor && dt) {
          editor.paste(dt);
        }
        // Keep editMenuOverlay's commandset listener from dispatching the
        // native command.
        event.stopPropagation();
      });
  }

  #readClipboardData() {
    try {
      const xferable = Cc["@mozilla.org/widget/transferable;1"].createInstance(
        Ci.nsITransferable
      );
      xferable.init(null);
      xferable.addDataFlavor("text/plain");
      const windowContext = window.browsingContext?.currentWindowContext;
      if (windowContext) {
        Services.clipboard.getData(
          xferable,
          Ci.nsIClipboard.kGlobalClipboard,
          windowContext
        );
      } else {
        Services.clipboard.getData(xferable, Ci.nsIClipboard.kGlobalClipboard);
      }
      const data = {};
      xferable.getTransferData("text/plain", data);
      const text = data.value?.QueryInterface(Ci.nsISupportsString).data;
      if (!text) {
        return null;
      }
      const dt = new DataTransfer();
      dt.setData("text/plain", text);
      return dt;
    } catch (e) {
      return null;
    }
  }

  #initSmartbarEditor() {
    const adapter = createEditor(this.inputField);
    adapter.input.maxLength = MAX_INPUT_LENGTH;
    this.#smartbarInputController = new lazy.SmartbarInputController(adapter);
    this.#smartbarEditor = adapter.editor;
    this.#initSmartbarContextMenu();
  }

  #ensureSmartbarEditor() {
    if (!this.#smartbarInputController) {
      this.#initSmartbarEditor();
    }
    return this.#smartbarEditor;
  }

  setInputFieldValue(val) {
    if (this.#smartbarInputController) {
      this.#smartbarInputController.setValue(val);
    } else {
      this.inputField.value = val;
    }
  }

  #setInputRangeText(replacement, start, end, selectionMode) {
    if (this.#smartbarInputController) {
      this.#smartbarInputController.setRangeText(
        replacement,
        start,
        end,
        selectionMode
      );
    } else {
      this.inputField.setRangeText(replacement, start, end, selectionMode);
    }
  }

  get smartbarAction() {
    return /** @type {SmartbarAction} */ (
      this.getAttribute("smartbar-action") || this.#smartbarAction
    );
  }

  /**
   * Gets the original detected intent model action.
   */
  get detectedIntent() {
    return /** @type {SmartbarAction} */ (this.#detectedIntent);
  }

  /**
   * Set to true when the chat assistant is in the middle of generating answers.
   */
  get assistantIsGenerating() {
    return this.#smartbarAssistantIsGenerating;
  }

  set assistantIsGenerating(value) {
    if (this.#smartbarAssistantIsGenerating == value) {
      return;
    }
    this.#smartbarAssistantIsGenerating = value;
    if (value) {
      this._inputCta.setAttribute("action", "stop");
    } else {
      this._inputCta.setAttribute("action", this.smartbarAction);
    }
  }

  /**
   * Gets the Smartbar location.
   *
   * @returns {SapLocation} The location of the smartbar
   */
  get sapLocation() {
    return this.#isSidebarMode ? "sidebar" : "fullpage";
  }

  /**
   * Gets the window mode for telemetry.
   *
   * @returns {WindowMode} The window mode.
   */
  get windowMode() {
    // For now smartbar is always in the Smart Window.
    return "smartwindow";
  }

  /**
   * Gets the AI Window if available.
   */
  get #aiWindow() {
    const root = /** @type {ShadowRoot} */ (this.getRootNode());
    return /** @type {AIWindow | null} */ (root.host?.closest("ai-window"));
  }

  /**
   * Gets conversation telemetry info from the parent ai-window.
   *
   * @returns {{chat_id: string, message_seq: number}} The conversation info
   */
  get conversationTelemetryInfo() {
    return {
      chat_id: this.#aiWindow?.conversationId ?? "",
      message_seq: this.#aiWindow?.conversationMessageCount ?? 0,
    };
  }

  /**
   * Gets the model name from the parent ai-window.
   *
   * @returns {string} The model name
   */
  get modelName() {
    return this.#aiWindow?.modelName ?? "";
  }

  /**
   * Gets the count of context tabs currently selected.
   *
   * @returns {number} The number of context websites
   */
  get contextWebsitesCount() {
    return this.getResolvedContextWebsites().length;
  }

  /**
   * Set smartbar action.
   *
   * @param {SmartbarAction} action
   */
  set smartbarAction(action) {
    if (this.#smartbarAction != action) {
      this.#smartbarAction = action;
      this.setAttribute("smartbar-action", action);
      if (!this.#smartbarAssistantIsGenerating) {
        this._inputCta.setAttribute("action", action);
      }
    }
  }

  get focusAndSelectionTarget() {
    return this.#smartbarInputController ?? this.inputField;
  }

  get textOverflowFadeEnabled() {
    return true;
  }

  // TODO (Bug 2085910): Enable adaptive history autofill in the smartbar.
  get adaptiveHistoryAutofillEnabled() {
    return false;
  }

  get autofillAllowed() {
    return !this.inputField.isHandlingMentions;
  }

  get skipsUnchangedAutofillPlaceholder() {
    return true;
  }

  /**
   * AI chat results, which only the smartbar shows, are always safe to pick.
   *
   * @param {UrlbarResult} [result]
   * @returns {boolean}
   */
  isSafeToPickResult(result) {
    return (
      result?.type == UrlbarShared.RESULT_TYPE.AI_CHAT ||
      super.isSafeToPickResult(result)
    );
  }

  /**
   * Function for tabs progress listener.
   *
   * @param {nsIBrowser} browser
   * @param {nsIWebProgress} webProgress
   *   The nsIWebProgress instance that fired the notification.
   */
  onLocationChange(browser, webProgress) {
    if (!webProgress.isTopLevel) {
      return;
    }

    if (browser == this.browserWindow.gBrowser.selectedBrowser) {
      this.#updateContextChips();
    }
  }

  /**
   * Passes DOM events to the _on_<event type> methods.
   *
   * @param {Event} event The event to handle.
   */
  handleEvent(event) {
    if (event.type === "shown") {
      const { chat_id, message_seq } = this.conversationTelemetryInfo;
      Glean.smartWindow.intentChangePreview.record({
        chat_id,
        current_intent: this.smartbarAction,
        location: this.sapLocation,
        message_seq: String(message_seq),
      });
      return;
    }

    // Forward custom input CTA events.
    if (event.type.startsWith("aiwindow-input-cta:")) {
      this.#handleSmartbarCtaAction(/** @type {CustomEvent} */ (event));
      return;
    }

    // Handle smartwindow chip remove events.
    if (event.type === "smartwindow-chip:remove") {
      const { url, groupId } = /** @type {CustomEvent} */ (event).detail;
      this.removeContextMention(groupId ?? url);
      const { chat_id, message_seq } = this.conversationTelemetryInfo;
      Glean.smartWindow.removeTab.record({
        chat_id,
        location: this.sapLocation,
        message_seq: String(message_seq),
        tabs_selected: String(this.#contextWebsites.length),
      });
      return;
    }

    super.handleEvent(event);
  }

  /**
   * Dispatches a smartbar-commit custom event.
   *
   * @param {Event} event - The event that triggered the actibrowser_aiwindow_smartbar_command_palette.json.
   * @param {string} value - The value to commit.
   * @param {SmartbarAction} [action] - The action to commit. Defaults to the
   *   current smartbar action.
   * @param {string} [submitType] - How the value was submitted (e.g. "enter"
   *   or "button"), forwarded for telemetry. Left unset when it should be
   *   inferred by the consumer.
   */
  #dispatchSmartbarCommitEvent(
    event,
    value,
    action = this.smartbarAction,
    submitType
  ) {
    this.dispatchEvent(
      new CustomEvent("smartbar-commit", {
        bubbles: true,
        composed: true,
        detail: {
          value,
          action,
          contextMentions: this.getResolvedContextWebsites(),
          contextPageUrl: this.getContextPageUrl(),
          detectedIntent: this.detectedIntent,
          event,
          location: this.sapLocation,
          searchProvider: this.controller.engineStore.default?.name,
          submitType,
        },
      })
    );
  }

  /**
   * Submit a chat event.
   *
   * @param {Event} event - The event that triggered the action.
   * @param {string} value - The value to commit.
   * @param {string} [submitType] - How the value was submitted (e.g. "enter"
   *   or "button").
   */
  submitChat(event, value, submitType) {
    this.smartbarAction = "chat";
    this.#dispatchSmartbarCommitEvent(
      event,
      value,
      this.smartbarAction,
      submitType
    );
  }

  /**
   * Routes Enter-key submissions in smartbar mode when queries are suppressed.
   * The suppressed branch of startQuery() has already cached a heuristic URL
   * UrlbarResult for URL-shaped input, so reuse it via pickResult() to share
   * the engagement telemetry and load path with the non-suppressed flow.
   * Otherwise the input is a chat prompt.
   *
   * @param {Event} event - The triggering event.
   */
  #handleSuppressedNavigation(event) {
    // A manual pick always wins over intent detection.
    if (this.#smartbarActionLocked) {
      this.#submitLockedAction(event);
      return;
    }
    if (this._resultForCurrentValue?.type == UrlbarShared.RESULT_TYPE.URL) {
      // pickResult() reads _lastSearchString for engagement telemetry. The
      // suppressed branch of startQuery() intentionally leaves it untouched
      // during typing, so set it here for the committed value only.
      this._lastSearchString = this.value;
      this.pickResult({ result: this._resultForCurrentValue, event });
      return;
    }
    this.submitChat(event, this.untrimmedValue);
  }

  get #shouldHandleSuppressedNavigation() {
    return (
      this._permanentlySuppressStartQuery ||
      this.inputField.hasMention ||
      this.#isAgentCommand
    );
  }

  /**
   * Handles user initiated action.
   *
   * @param {CustomEvent} event - The event that triggered the action.
   */
  #handleSmartbarCtaAction(event) {
    if (event.type === "aiwindow-input-cta:on-stop") {
      this.dispatchEvent(
        new CustomEvent("smartbar-stop-generation", {
          bubbles: true,
          composed: true,
        })
      );
      return;
    }

    const isExplicitAction =
      event.type === "aiwindow-input-cta:on-action-change" ||
      event.type === "aiwindow-input-cta:on-search-engine-select";

    // Picking an action or engine only locks the button; it doesn't submit.
    // Submit happens via the primary button or Enter, so return focus to input.
    if (isExplicitAction) {
      if (event.type === "aiwindow-input-cta:on-search-engine-select") {
        this.#smartbarSearchEngineName = event.detail.engineName ?? "";
        this.smartbarAction = "search";
      } else {
        this.#smartbarSearchEngineName = "";
        this.smartbarAction = event.detail.action;
      }
      this.#smartbarActionLocked = true;
      this.#updateGoGuardrail();
      this.#updateCtaSearchEngineInfo();
      this.focus();
      return;
    }

    this.smartbarAction = event.detail.action;
    if (!this.focused) {
      // The CTA can be clicked when the input is not focused:
      // Start an engagement session if none is currently open.
      this.controller.session.start(event, null, this.value);
    }
    this.handleNavigation({ event });
  }

  /**
   * Whether a submission should be routed through the manually locked action
   * rather than the generic navigation path. A deliberately keyboard-selected
   * suggestion row (not an auto-selected heuristic) takes precedence over a
   * manual pick.
   *
   * @returns {boolean}
   */
  #shouldSubmitLockedAction() {
    if (!this.#smartbarActionLocked || this.isComposing) {
      return false;
    }
    let element = this.view.selectedElement;
    let result = this.view.getResultFromElement(element);
    const hasSelectedSuggestionRow =
      element && result && !result.heuristic && this.isSafeToPickResult(result);
    return !hasSelectedSuggestionRow;
  }

  /**
   * Submits the Smartbar honoring a manually locked action, so the user's
   * explicit choice wins over the live intent guess. Does nothing on an empty
   * value, and the "Go" guardrail blocks navigation for non-URL text.
   *
   * @param {Event} event - The event that triggered the submission.
   */
  #submitLockedAction(event) {
    const value = this.untrimmedValue;
    if (!value.trim()) {
      return;
    }

    switch (this.smartbarAction) {
      case "chat":
        this.submitChat(event, value);
        break;
      case "search":
        this.#submitSearch(event, value);
        break;
      case "navigate":
        if (this.#goBlocked) {
          return;
        }
        this.#submitNavigate(event, value);
        break;
    }
  }

  /**
   * Runs a search for the given value using the remembered engine (from
   * "Search with…") or the default engine.
   *
   * @param {Event} event - The triggering event.
   * @param {string} value - The value to search for.
   */
  #submitSearch(event, value) {
    const engine =
      (this.#smartbarSearchEngineName &&
        this.controller.engineStore.getEngineByName(
          this.#smartbarSearchEngineName
        )) ||
      this.controller.engineStore.default;
    if (!engine) {
      return;
    }
    this.controller.session.record(event, {
      searchString: value,
      searchSource: this.getSearchSource(event),
      selType: "search_button",
      result: null,
      windowMode: this.windowMode,
    });
    let where = this.controller.whereToOpen(event);
    this.#dispatchSmartbarCommitEvent(event, value);
    let searchData = this.getSearchData({
      engine,
      event,
      query: value,
    });
    this.parentController.openSERP(
      engine.id,
      value,
      where,
      false,
      this.selectedBrowserId,
      searchData
    );
  }

  /**
   * Navigates to the given value as a URL.
   *
   * @param {Event} event - The triggering event.
   * @param {string} value - The value to navigate to.
   */
  #submitNavigate(event, value) {
    let flags = Ci.nsIURIFixup.FIXUP_FLAG_FIX_SCHEME_TYPOS;
    if (this.isPrivate) {
      flags |= Ci.nsIURIFixup.FIXUP_FLAG_PRIVATE_CONTEXT;
    }
    const fixupInfo = Services.uriFixup.getFixupURIInfo(value, flags);
    this.controller.session.record(event, {
      searchString: value,
      searchSource: this.getSearchSource(event),
      selType: "navigate_button",
      result: null,
      windowMode: this.windowMode,
    });
    this.#dispatchSmartbarCommitEvent(event, value);
    this.loadURL({
      loadRequest: {
        urlLoad: { url: fixupInfo.preferredURI.spec, postData: null },
      },
      event,
      where: this.controller.whereToOpen(event),
      params: {
        allowInheritPrincipal: false,
      },
    });
  }

  /**
   * Whether the "Go" guardrail currently blocks submission: the user locked the
   * "Go" action but the typed text doesn't look like a web address. The live
   * intent guess (#detectedIntent) recognizes URL-shaped input as "navigate".
   *
   * @returns {boolean}
   */
  get #goBlocked() {
    return (
      this.#smartbarActionLocked &&
      this.smartbarAction === "navigate" &&
      !!this.untrimmedValue.trim() &&
      this.#detectedIntent !== "navigate"
    );
  }

  /**
   * Reflects the "Go" guardrail state onto the CTA button, making the primary
   * button inert (but leaving the dropdown usable) while it's blocked.
   */
  #updateGoGuardrail() {
    this._inputCta?.toggleAttribute("submit-disabled", this.#goBlocked);
  }

  /**
   * Whether the current input is a known Agent command such as
   * "/watch ...". The input is submitted to chat so the
   * agent router can handle it
   *
   * @returns {boolean}
   */
  get #isAgentCommand() {
    return isAgentCommand(this.untrimmedValue);
  }

  /**
   * The multiline editor tracks composition itself.
   *
   * @type {boolean}
   */
  get isComposing() {
    return this.editor.composing;
  }

  /**
   * Submits agent commands, suppressed queries and locked actions to chat or
   * to the locked action instead of navigating.
   *
   * @param {Parameters<UrlbarInputBase["handleNavigation"]>[0]} params
   */
  handleNavigation(params) {
    let { event } = params;
    // A leading "/command" is an agent command.
    // Submit it to chat so the agent router handles it rather
    // than loading it as a file path (e.g. "file:///monitor")
    if (this.#isAgentCommand) {
      const commandId = getAgentCommandId(this.untrimmedValue);
      if (commandId) {
        const { chat_id, message_seq } = this.conversationTelemetryInfo;
        Glean.smartWindow.agentCommandSelect.record({
          agent: commandId,
          chat_id,
          location: this.sapLocation,
          message_seq: String(message_seq),
          source: "manual",
        });
      }
      this.submitChat(event, this.untrimmedValue);
      return;
    }

    // When queries are suppressed (e.g. while a chat is active) or if the
    // smartbar includes inline @mentions, submit directly to chat. Route based
    // on the inferred smartbar action.
    if (this.#shouldHandleSuppressedNavigation) {
      this.#handleSuppressedNavigation(event);
      return;
    }

    // A keyboard-selected suggestion row wins over a manual action pick, but
    // an auto-selected heuristic does not: a locked action otherwise
    // determines the submission, honoring the user's explicit choice over the
    // live guess.
    if (this.#shouldSubmitLockedAction()) {
      this.#submitLockedAction(event);
      return;
    }

    super.handleNavigation(params);
  }

  /**
   * Whether pickResult() implements the result menu's commands for opening a
   * result in a new tab or window. It doesn't, so the menu withholds them.
   *
   * @returns {boolean}
   */
  get handlesOpenInCommands() {
    return false;
  }

  clearSmartbarInput() {
    this.value = "";
    this.overrideValue = "";
    this._lastSearchString = "";
    this._autofillPlaceholder = null;
    this._resultForCurrentValue = null;
    // Reset to the default action and resume guessing on the next input.
    this.#smartbarActionLocked = false;
    this.#smartbarSearchEngineName = "";
    this.smartbarAction = DEFAULT_SMARTBAR_ACTION;
    this.#detectedIntent = "";
    this.#updateGoGuardrail();
    this.#updateCtaSearchEngineInfo();
    this.#contextWebsites = [];
    this.#updateContextChips();
    this.dispatchEvent(
      new CustomEvent("smartbar-context-chips-changed", {
        bubbles: true,
      })
    );
    this.setSelectionRange(0, 0);
    this.view.close();
  }

  /**
   * The smartbar has no URI to revert to, so reverting keeps the typed value.
   */
  handleRevert() {
    this.overrideValue = null;
    this.searchMode = null;
  }

  /**
   * Invoked by the controller when a query starts.
   *
   * @param {UrlbarQueryContext} _queryContext
   */
  onQueryStarted(_queryContext) {
    this.#smartbarActionPending = true;
  }

  /**
   * Invoked by the controller when query results are received.
   *
   * @param {UrlbarQueryContext} queryContext
   */
  onQueryResults(queryContext) {
    if (
      queryContext.pendingHeuristicProviders.size ||
      !this.#smartbarActionPending
    ) {
      return;
    }
    this.#smartbarActionPending = false;
    this.#updateSmartbarCTAButton(queryContext.results[0]);
  }

  /**
   * Invoked by the controller when a query is cancelled, before
   * onQueryFinished.
   */
  onQueryCancelled() {
    this.#smartbarActionPending = false;
  }

  /**
   * Invoked by the controller when a query finishes.
   *
   * @param {UrlbarQueryContext} queryContext
   */
  onQueryFinished(queryContext) {
    if (this.#smartbarActionPending) {
      this.#smartbarActionPending = false;
      this.#updateSmartbarCTAButton(queryContext.results[0]);
    }
    // Calling #updatePanelScrollFade to ensure `has-overflow` is not stale.
    this.#updatePanelScrollFade();
  }

  /**
   * Suppresses running search queries.
   *
   * @param {object} [options]
   * @param {boolean} [options.permanent] Whether suppression persists until explicitly cleared.
   */
  suppressStartQuery({ permanent = false } = {}) {
    this._suppressStartQuery = true;
    if (permanent) {
      this._permanentlySuppressStartQuery = true;
    }
  }

  /**
   * Clears search query suppression.
   */
  unsuppressStartQuery() {
    this._suppressStartQuery = false;
    this._permanentlySuppressStartQuery = false;
  }

  /**
   * Starts a query based on the current input value.
   *
   * @param {object} [options]
   *   Object options
   * @param {boolean} [options.allowAutofill]
   *   Whether or not to allow providers to include autofill results.
   * @param {boolean} [options.autofillIgnoresSelection]
   *   Normally we autofill only if the cursor is at the end of the string,
   *   if this is set we'll autofill regardless of selection.
   * @param {string} [options.searchString]
   *   The search string.  If not given, the current input value is used.
   *   Otherwise, the current input value must start with this value.
   * @param {boolean} [options.resetSearchState]
   *   If this is the first search of a user interaction with the input, set
   *   this to true (the default) so that search-related state from the previous
   *   interaction doesn't interfere with the new interaction.  Otherwise set it
   *   to false so that state is maintained during a single interaction.  The
   *   intended use for this parameter is that it should be set to false when
   *   this method is called due to input events.
   * @param {event} [options.event]
   *   The user-generated event that triggered the query, if any.  If given, we
   *   will record engagement event telemetry for the query.
   */
  startQuery({
    allowAutofill,
    autofillIgnoresSelection = false,
    searchString,
    resetSearchState = true,
    event,
  } = {}) {
    // When mentions/command panel is open, skip queries triggered by input events and
    // close the suggestions view. The mentions/command plugin will handle querying
    // providers directly.
    const isHandlingMentions = this.inputField.isHandlingMentions;
    const isHandlingCommands = this.inputField.isHandlingCommands;
    if (
      (isHandlingMentions || isHandlingCommands || this.#isAgentCommand) &&
      event
    ) {
      this.view.close();
      // no query runs so refresh the CTA state directly
      this.#updateSmartbarCTAButton();
      return;
    }

    // When the mentions panel or an agent command is open, skip the validation
    // since the value includes an "@"/"/" prefix but searchString doesn’t.
    if (!searchString) {
      searchString =
        this.getAttribute("pageproxystate") == "valid" ? "" : this.value;
    } else if (
      !isHandlingMentions &&
      !isHandlingCommands &&
      !this.#isAgentCommand &&
      !this.value.startsWith(searchString)
    ) {
      throw new Error("The current value doesn't start with the search string");
    }

    let queryContext = this.#makeQueryContext({
      allowAutofill,
      event,
      searchString,
    });

    if (event) {
      this.controller.session.start(event, queryContext, searchString);
    }

    if (this._suppressStartQuery || this._permanentlySuppressStartQuery) {
      // Provider results are skipped in this branch (e.g. while a chat is
      // active in the Smart Window). Reuse UrlbarProviderHeuristicFallback's
      // URL detection so URL-shaped input is still recognized as a navigation,
      // and so pickResult() can drive the engagement telemetry + load path
      // used everywhere else. Leave _lastSearchString alone — callers (and
      // tests) rely on it preserving the last actually-run search;
      // #handleSuppressedNavigation sets it just before pickResult().
      const result =
        lazy.UrlbarProviderHeuristicFallback.matchUnknownUrl(queryContext);
      this.setResultForCurrentValue(result);
      this.#updateSmartbarCTAButton(result);
      return;
    }

    this._autofillIgnoresSelection = autofillIgnoresSelection;
    if (resetSearchState) {
      this._resetSearchState();
    }

    if (this.searchMode) {
      this.confirmSearchMode();
    }

    this._lastSearchString = searchString;
    this._valueOnLastSearch = this.value;

    // TODO (Bug 1522902): This promise is necessary for tests, because some
    // tests are not listening for completion when starting a query through
    // other methods than startQuery (input events for example).
    this.lastQueryContextPromise = this.controller.startQuery(queryContext);
  }

  /**
   * Overrides the CTA action when a non-heuristic result is picked. The
   * heuristic result, and the typed URL loaded without a result, should
   * respect the CTA mode, so leave `action` undefined to fall back to it.
   *
   * @param {Event} event
   * @param {?UrlbarResult} result
   */
  sapBeforeLoad(event, result) {
    let action;
    if (result && !result.heuristic) {
      switch (result.type) {
        case UrlbarShared.RESULT_TYPE.SEARCH:
          action = "search";
          break;
        case UrlbarShared.RESULT_TYPE.AI_CHAT:
          action = "chat";
          break;
        default:
          action = "navigate";
      }
    }
    this.#dispatchSmartbarCommitEvent(event, this.untrimmedValue, action);
  }

  // Getters and Setters below.

  get editor() {
    return this.#ensureSmartbarEditor();
  }

  get focused() {
    const input = this.#smartbarInputController?.input ?? this.inputField;
    return !!input && input.getRootNode().activeElement === input;
  }

  get smartbarButtonContainer() {
    return this.querySelector(".smartbar-button-container");
  }

  /**
   * Move focus to the first focusable button in the smartbar action button
   * container, skipping any that are hidden or disabled. Only meaningful
   * in smartbar mode, where at least one action button is always visible
   * and enabled.
   */
  focusFirstActionButton() {
    /** @type {HTMLElement} */ (
      this.smartbarButtonContainer.querySelector(
        ":scope > :not([hidden]):not([disabled])"
      )
    ).focus();
  }

  /**
   * Move focus to the last focusable element in the smartbar action button
   * container. Recurses through visible shadow trees so split-button
   * hosts (e.g. input-cta's chevron) land on their deepest last
   * tabbable, making the reverse Tab cycle symmetric with the forward
   * one. Layout-agnostic: doesn't assume a particular last button or
   * wrapping element. Only meaningful in smartbar mode.
   */
  focusLastActionButton() {
    const buttons = this.smartbarButtonContainer.querySelectorAll(
      ":scope > :not([hidden]):not([disabled])"
    );
    const lastHost = /** @type {HTMLElement} */ (buttons[buttons.length - 1]);
    let last = lastHost;
    const walk = node => {
      if (node.checkVisibility && !node.checkVisibility()) {
        return;
      }
      if (this.#isTabbable(node)) {
        last = node;
      }
      if (node.shadowRoot) {
        for (const child of node.shadowRoot.children) {
          walk(child);
        }
      }
      for (const child of node.children) {
        walk(child);
      }
    };
    walk(lastHost);
    /** @type {HTMLElement} */ (last).focus();
  }

  /**
   * Whether `el` participates in Tab navigation. Matches the browser's
   * tab-order rule (`tabIndex >= 0`, excluding disabled and `<link>`)
   * so callers can predict where default Tab would land.
   *
   * @param {Element | null | undefined} el
   * @returns {boolean}
   */
  #isTabbable(el) {
    return el && !el.disabled && el.tabIndex >= 0 && el.localName != "link";
  }

  /**
   * Walks up from `target` through normal DOM and shadow root boundaries
   * (via `parentNode || host`) to determine whether `container` is an
   * ancestor. Works regardless of shadow root mode (open or closed).
   *
   * @param {Node | null | undefined} target
   * @param {Node | null | undefined} container
   * @returns {boolean}
   */
  #isInsideContainer(target, container) {
    while (target && target != container) {
      target = target.parentNode || target.host;
    }
    return !!target;
  }

  /**
   * Tab handler for keydown events originating inside the smartbar action
   * button container. Mirrors the urlbar's circular Tab pattern: Tab from
   * the last action button wraps back to the first result; Shift+Tab from
   * the first wraps to the last.
   *
   * @param {KeyboardEvent} event
   */
  #onActionButtonsKeyDown(event) {
    // Escape from any action button closes the suggestions and returns
    // focus to the input, mirroring the behaviour when Escape is pressed
    // from the input itself.
    if (event.keyCode == KeyEvent.DOM_VK_ESCAPE && this.view.isOpen) {
      this.view.close();
      this.focus();
      event.preventDefault();
      return;
    }
    if (event.keyCode != KeyEvent.DOM_VK_TAB || !this.view.isOpen) {
      return;
    }
    const container = this.smartbarButtonContainer;
    const buttons = [
      ...container.querySelectorAll(":scope > :not([hidden]):not([disabled])"),
    ];
    if (!buttons.length) {
      return;
    }
    // Walk up from the composed target through normal DOM and shadow
    // root boundaries (via `parentNode || host`) to find the action
    // button host containing the focused element. composedPath() would
    // skip closed shadow root boundaries, so we walk manually.
    let focused = event.composedTarget;
    while (focused && !buttons.includes(focused)) {
      focused = focused.parentNode || focused.host;
    }
    if (!focused) {
      return;
    }
    // The inner focused element (e.g. the main button or chevron of a
    // split moz-button). If a tabbable sibling exists in the same shadow
    // tree, let default Tab cycle into it before wrapping.
    const innerTarget = /** @type {HTMLElement} */ (event.composedTarget);
    const adjacent = event.shiftKey
      ? innerTarget?.previousElementSibling
      : innerTarget?.nextElementSibling;
    if (this.#isTabbable(adjacent)) {
      return;
    }

    if (event.shiftKey && focused == buttons[0]) {
      this.focus();
      this.view.selectBy(1, { reverse: true, userPressedTab: true });
      event.preventDefault();
    } else if (!event.shiftKey && focused == buttons[buttons.length - 1]) {
      this.focus();
      this.view.selectBy(1, { reverse: false, userPressedTab: true });
      event.preventDefault();
    }
  }

  get value() {
    return this.#smartbarInputController?.value ?? this.inputField.value;
  }

  set value(val) {
    this.setValue(val, { allowTrim: true });
  }

  async #updatePopoverAnchor() {
    if (!this.#canOpenPopover) {
      return;
    }
    if (document.fullscreenElement) {
      // Toolbars are hidden in DOM fullscreen mode, so we can't get proper
      // layout information and need to retry after leaving that mode.
      this.browserWindow.addEventListener(
        "fullscreen",
        () => {
          this.#updatePopoverAnchor();
        },
        { once: true }
      );
      return;
    }
    await this.#measurePopoverAnchor();
  }

  #openPopover() {
    if (!this.#canOpenPopover || this.hasAttribute("expanded")) {
      // Do not expand if the Urlbar does not support being expanded or it is
      // already expanded.
      return;
    }
    if (!this.view.isOpen) {
      return;
    }

    this.setAttribute("expanded", "true");
  }

  #closePopover() {
    // If reduce motion is enabled, we want to collapse the Urlbar here so the
    // user sees only sees two states: not expanded, and expanded with the view
    // open.
    if (!this.hasAttribute("expanded") || this.view.isOpen) {
      return;
    }

    this.removeAttribute("expanded");
  }

  updatePopover() {
    if (this.view.isOpen) {
      this.#openPopover();
    } else {
      this.#closePopover();
    }
  }

  /**
   * The smartbar's pageproxystate attribute is managed directly by the AI
   * Window (see ai-window.mjs), not through this method as the address bar
   * does.
   */
  setPageProxyState() {}

  sapSearchEngineUpdated() {
    this.#updateCtaSearchEngineInfo();
  }

  // Private methods below.

  #releasePopoverAnchor() {
    try {
      this.hidePopover();
    } catch (ex) {
      // No big deal if not a popover already.
    }
    this.#popoverAnchorUpdateKey = {};
  }

  incrementPopoverBlockerCount() {
    this.#popoverBlockerCount++;
    if (this.#popoverBlockerCount == 1) {
      this.#releasePopoverAnchor();
    }
  }

  decrementPopoverBlockerCount() {
    if (this.#popoverBlockerCount > 0) {
      this.#popoverBlockerCount--;
    }
    if (this.#popoverBlockerCount === 0) {
      this.#updatePopoverAnchor();
    }
  }

  async #measurePopoverAnchor() {
    this.#releasePopoverAnchor();

    // When this method gets called a second time before the first call
    // finishes, we need to disregard the first one.
    let updateKey = {};
    this.#popoverAnchorUpdateKey = updateKey;
    await window.promiseDocumentFlushed(() => {});
    await new Promise(resolve => {
      window.requestAnimationFrame(() => {
        if (this.#popoverAnchorUpdateKey != updateKey || !this.isConnected) {
          return;
        }

        this.#popoverAnchor.style.setProperty(
          "--urlbar-container-height",
          px(getBoundsWithoutFlushing(this.#popoverAnchor).height)
        );

        if (this.#popoverBlockerCount) {
          return;
        }

        this.showPopover();

        resolve();
      });
    });
  }

  /**
   * Sets the input field value.
   *
   * @param {string} val The new value to set.
   * @param {object} [options] Options for setting.
   * @param {boolean} [options.allowTrim] Whether the value can be trimmed.
   * @param {string} [options.untrimmedValue] Override for this._untrimmedValue.
   * @param {boolean} [options.valueIsTyped] Override for this.valueIsTypede.
   * @param {string} [options.actionType] Value for the `actiontype` attribute.
   *
   * @returns {string} The set value.
   */
  setValue(
    val,
    {
      allowTrim = false,
      untrimmedValue = null,
      valueIsTyped = false,
      actionType = undefined,
    } = {}
  ) {
    // Don't expose internal about:reader URLs to the user.
    let originalUrl = lazy.ReaderMode.getOriginalUrlObjectForDisplay(val);
    if (originalUrl) {
      val = originalUrl.displaySpec;
    }
    this._untrimmedValue = untrimmedValue ?? val;
    this._protocolIsTrimmed = false;
    this._wwwIsTrimmed = false;
    if (allowTrim) {
      let oldVal = val;
      val = this._trimValue(val);
      // Derive what was trimmed from the authoritative prefix logic (a "www."
      // is only ever stripped together with the protocol). _trimValue may
      // decline to trim (e.g. RTL or mixed-content values), so also confirm the
      // prefix was actually removed from the displayed value.
      let trimmedPrefix = lazy.BrowserUIUtils.getTrimmedURLPrefix(oldVal);
      if (trimmedPrefix && !val.startsWith(trimmedPrefix)) {
        this._protocolIsTrimmed = trimmedPrefix.startsWith(
          lazy.BrowserUIUtils.trimURLProtocol
        );
        this._wwwIsTrimmed = trimmedPrefix.endsWith("www.");
      }
    }

    this.valueIsTyped = valueIsTyped;
    this._resultForCurrentValue = null;
    this.setInputFieldValue(val);
    this.formatValue();

    if (actionType !== undefined) {
      this.setAttribute("actiontype", actionType);
    } else {
      this.removeAttribute("actiontype");
    }

    // Dispatch ValueChange event for accessibility.
    let event = document.createEvent("Events");
    event.initEvent("ValueChange", true, true);
    this.inputField.dispatchEvent(event);

    return val;
  }

  /**
   * Autofills a value into the input.  The value will be autofilled regardless
   * of the input's current value.
   *
   * @param {object} options
   *   The options object.
   * @param {string} options.value
   *   The value to autofill.
   * @param {number} options.selectionStart
   *   The new selectionStart.
   * @param {number} options.selectionEnd
   *   The new selectionEnd.
   * @param {"origin" | "url" | "adaptive_url" | "adaptive_origin"} options.type
   *   The autofill type.
   * @param {string} options.adaptiveHistoryInput
   *   If the autofill type is "adaptive_url" or "adaptive_origin", this is the
   *   matching `input` value from adaptive history.
   * @param {string} [options.untrimmedValue]
   *   Untrimmed value including a protocol.
   */
  _autofillValue({
    value,
    selectionStart,
    selectionEnd,
    type,
    adaptiveHistoryInput,
    untrimmedValue,
  }) {
    // The smartbar editor dispatches `selectionchange` synchronously: Prevent
    // `_on_selectionchange` from applying the autofill as user text before
    // `_autofillPlaceholder` is set.
    this._applyingAutofill = true;
    try {
      // When the value only appends an autocompleted suffix, replace just the
      // suffix instead of the whole value.
      if (this.value === value.substring(0, selectionStart)) {
        this._untrimmedValue = untrimmedValue ?? value;
        this._resultForCurrentValue = null;
        this.#setInputRangeText(
          value.substring(selectionStart),
          selectionStart,
          this.value.length,
          "select"
        );
        this.formatValue();
      } else {
        this.setValue(value, { untrimmedValue });
        this.setSelectionRange(selectionStart, selectionEnd);
      }
      this._autofillPlaceholder = {
        value,
        type,
        adaptiveHistoryInput,
        selectionStart,
        selectionEnd,
        untrimmedValue,
      };
    } finally {
      this._applyingAutofill = false;
    }
  }

  /**
   * Whether Paste and Go should be enabled.
   *
   * @returns {boolean}
   */
  pasteAndGoEnabled() {
    return Services.clipboard.hasDataMatchingFlavors(
      ["text/plain"],
      Ci.nsIClipboard.kGlobalClipboard
    );
  }

  /**
   * Pastes the clipboard into the input for Paste and Go.
   */
  pasteForPasteAndGo() {
    const clipboardText = this.#readClipboardData()?.getData("text/plain");
    if (!clipboardText) {
      return;
    }
    this.value = clipboardText;
  }

  /**
   * Updates the default engine and available engines for the input-cta.
   */
  async #updateCtaSearchEngineInfo() {
    try {
      await this.controller.engineStore.init();
    } catch {
      // Search service failed.
      return;
    }

    // Reflect the engine picked from "Search with…", falling back to the
    // default engine when none was chosen.
    const engine =
      (this.#smartbarSearchEngineName &&
        this.controller.engineStore.getEngineByName(
          this.#smartbarSearchEngineName
        )) ||
      this.controller.engineStore.default;

    this._inputCta.searchEngineInfo = {
      name: engine.name,
      icon: await engine.getIconURL(),
    };

    this._inputCta.searchEngines = await Promise.all(
      this.controller.engineStore
        .getEngines()
        .filter(e => !e.hideOneOffButton)
        .map(async e => ({
          name: e.name,
          icon: await e.getIconURL(),
        }))
    );
  }

  /**
   * The smartbar picks a search engine through its action button and never
   * enters search mode.
   *
   * @returns {?SearchMode}
   */
  get searchMode() {
    return null;
  }

  set searchMode(/** @type {?SearchModeInput} */ _searchMode) {}

  async setSearchMode(_searchMode, _browser) {}

  /**
   * The smartbar picks a search engine through its action button, not the
   * Unified Search Button.
   */
  setUnifiedSearchButtonAvailability() {}

  /**
   * The smartbar's placeholder is static markup (see the "smartbar-placeholder"
   * l10n id in #markup), so unlike the address bar it never needs to reflect
   * the default search engine.
   */
  updatePlaceholder() {}

  _setPlaceholder(_engineName) {
    document.l10n.setAttributes(this.inputField, "smartbar-placeholder");
  }

  /**
   * Keep the view open when focus moves to any action button so the user can
   * Tab back to the result list. The ancestor walk crosses shadow roots
   * because the action buttons are custom elements with their own shadow
   * trees.
   *
   * @param {FocusEvent} event
   */
  shouldCloseViewOnBlur(event) {
    return !this.#isInsideContainer(
      event.relatedTarget,
      this.smartbarButtonContainer
    );
  }

  // Event handlers below.

  /**
   * The base listens for auxclick, but the smartbar doesn't act on it.
   */
  _on_auxclick() {}

  _on_click(event) {
    switch (event.target) {
      case this.inputField:
      case this._inputContainer:
        this.maybeUntrimUrl();
        break;

      case this._searchModeIndicatorClose:
        if (event.button != 2) {
          this.searchMode = null;
          if (this.view.oneOffSearchButtons) {
            this.view.oneOffSearchButtons.selectedButton = null;
          }
          if (this.view.isOpen) {
            this.startQuery({
              event,
            });
          }
        }
        break;

      case this._revertButton:
        this.handleRevert();
        this.select();
        break;

      case this.goButton:
        this.handleCommand(event);
        break;
    }
  }

  /**
   * Unlike the address bar, the smartbar keeps its selection on right-click.
   */
  _on_contextmenu() {}

  _on_focus(event) {
    logger().debug("Focus Event");
    if (!this._hideFocus) {
      this.toggleAttribute("focused", true);
    }

    // If the value was trimmed, check whether we should untrim it.
    // This is necessary when a protocol was typed, but the whole url has
    // invalid parts, like the origin, then editing and confirming the trimmed
    // value would execute a search instead of visiting the typed url.
    // When "www." was trimmed we always untrim, so the user sees the full URL
    // and has to explicitly remove the prefix to load the bare domain.
    if (this._protocolIsTrimmed || this._wwwIsTrimmed) {
      let untrim = this._wwwIsTrimmed;
      if (!untrim) {
        let fixedDisplaySpec = UrlbarContentUtils.getFixupPrimitives(
          this.value,
          this.isPrivate
        )?.preferredURIDisplaySpec;
        if (fixedDisplaySpec) {
          let expectedDisplaySpec = UrlbarContentUtils.getDisplaySpec(
            this._untrimmedValue
          );
          if (expectedDisplaySpec == null) {
            untrim = true;
          } else if (
            UrlbarPrefs.getScotchBonnetPref("trimHttps") &&
            this._untrimmedValue.startsWith("https://")
          ) {
            untrim =
              fixedDisplaySpec.replace("http://", "https://") !=
              expectedDisplaySpec; // FIXME bug 1847723: Figure out a way to do this without manually messing with the fixed up URI.
          } else {
            untrim = fixedDisplaySpec != expectedDisplaySpec;
          }
        }
      }
      if (untrim) {
        this.setValue(this._untrimmedValue);
      }
    }

    if (this.focusedViaMousedown && !this._permanentlySuppressStartQuery) {
      this.view.autoOpen({ event });
    } else if (this._untrimOnFocusAfterKeydown) {
      // While the mousedown focus has more complex implications due to drag
      // and double-click select, we can untrim immediately when the urlbar is
      // focused by a keyboard shortcut.
      this.maybeUntrimUrl({ ignoreSelection: true });
    }

    this._updateUrlTooltip();
    this.formatValue();

    // Hide popup notifications, to reduce visual noise.
    if (
      this.getAttribute("pageproxystate") != "valid" &&
      this.browserWindow.UpdatePopupNotificationsVisibility
    ) {
      this.browserWindow.UpdatePopupNotificationsVisibility();
    }

    Services.obs.notifyObservers(null, "urlbar-focus");
  }

  _on_mousedown(event) {
    switch (event.currentTarget) {
      case this: {
        this._mousedownOnUrlbarDescendant = true;
        if (
          !this.#isInsideContainer(event.composedTarget, this.inputField) &&
          event.composedTarget != this._inputContainer
        ) {
          if (
            this.#isInsideContainer(
              event.composedTarget,
              this.smartbarButtonContainer
            )
          ) {
            event.preventDefault();
          }
          break;
        }

        this.focusedViaMousedown = !this.focused;

        // Keep the focus status, since the attribute may be changed
        // upon calling this.focus().
        const hasFocus = this.hasAttribute("focused");
        if (!this.#isInsideContainer(event.composedTarget, this.inputField)) {
          this.focus();
        }

        // The rest of this case only cares about left clicks.
        if (event.button != 0) {
          break;
        }

        // Clear any previous selection unless we are focused, to ensure it
        // doesn't affect drag selection.

        // Do not suppress the focus border if we are already focused. If we
        // did, we'd hide the focus border briefly then show it again if the
        // user has Top Sites disabled, creating a flashing effect.
        this.view.autoOpen({
          event,
          suppressFocusBorder: !hasFocus,
        });
        break;
      }
      case this.eventWindow:
        if (this._mousedownOnUrlbarDescendant) {
          this._mousedownOnUrlbarDescendant = false;
          break;
        }
        // Don't close the view when clicking on a tab; we may want to keep the
        // view open on tab switch, and the TabSelect event arrived earlier.
        if (event.target.closest("tab")) {
          break;
        }

        // Close the view when clicking on toolbars and other UI pieces that
        // might not automatically remove focus from the input.
        // Respect the autohide preference for easier inspecting/debugging via
        // the browser toolbox.
        if (!UrlbarPrefs.get("ui.popup.disable_autohide")) {
          if (this.view.isOpen && !this.hasAttribute("focused")) {
            // In this case, as blur event never happen from the inputField, we
            // record abandonment event explicitly.
            let blurEvent = new FocusEvent("blur", {
              relatedTarget: this.inputField,
            });
            this.controller.session.record(blurEvent, {
              searchString: this._lastSearchString,
              searchSource: this.getSearchSource(blurEvent),
              windowMode: this.windowMode,
            });
          }

          this.view.close();
        }
        break;
    }
  }

  _on_input(event) {
    if (
      this._autofillPlaceholder &&
      this.value === this.overrideValue &&
      (event.inputType === "deleteContentBackward" ||
        event.inputType === "deleteContentForward")
    ) {
      // Take a telemetry if user deleted whole autofilled value.
      this.parentController.recordAutofillDeletion();
    }

    const previousCommandId = this.#isAgentCommand
      ? getAgentCommandId(this.untrimmedValue)
      : null;

    let value = this.value;
    this.valueIsTyped = true;
    this._untrimmedValue = value;
    this._protocolIsTrimmed = false;
    this._wwwIsTrimmed = false;
    this._resultForCurrentValue = null;

    this.overrideValue = value;
    // Unset userSelectionBehavior because the user is modifying the search
    // string, thus there's no valid selection. This is also used by the view
    // to set "aria-activedescendant", thus it should never get stale.
    this.controller.userSelectionBehavior = "none";

    let compositionState = this.#compositionState;
    let compositionClosedPopup = this.#compositionClosedPopup;

    // Clear composition values if we're no more composing.
    if (this.#compositionState != UrlbarShared.COMPOSITION.COMPOSING) {
      this.#compositionState = UrlbarShared.COMPOSITION.NONE;
      this.#compositionClosedPopup = false;
    }

    if (compositionState == UrlbarShared.COMPOSITION.COMPOSING && event.data) {
      this.#compositionHadText = true;
    }

    this.toggleAttribute("usertyping", !!value);
    this.removeAttribute("actiontype");

    if (
      this.getAttribute("pageproxystate") == "valid" &&
      this.value != this._lastValidURLStr
    ) {
      this.setPageProxyState("invalid", true);
    }

    if (previousCommandId && event.inputType && !this.#isAgentCommand) {
      const { chat_id, message_seq } = this.conversationTelemetryInfo;
      Glean.smartWindow.agentCommandRemove.record({
        agent: previousCommandId,
        chat_id,
        location: this.sapLocation,
        message_seq: String(message_seq),
        source: "manual",
      });
    }

    // Suppress queries when there are inline mentions or command.
    if (this.inputField.hasMention || this.#isAgentCommand) {
      this.suppressStartQuery();
    } else if (!this._permanentlySuppressStartQuery) {
      this.unsuppressStartQuery();
    }

    if (!value) {
      this.#updateSmartbarCTAButton();
    }

    if (this.view.isOpen) {
      // UrlbarView rolls up all popups when it opens, but we should
      // do the same for SmartbarInput when it's already open in case
      // a tab preview was opened
      this.view.maybeRollupPopups();

      // TODO (bug 2014773): The smartbar doesn't show results for an empty
      // input yet.
      if (!value) {
        this.view.clear();
        if (!this.searchMode || !this.view.oneOffSearchButtons?.hasView) {
          this.view.close();
          return;
        }
      }
    } else {
      this.view.clear();
    }

    this.view.removeAccessibleFocus();

    // During composition with an IME, the following events happen in order:
    // 1. a compositionstart event
    // 2. some input events
    // 3. a compositionend event
    // 4. an input event (some IMEs may skip this when step 3 has empty data)

    // We should do nothing during composition or if composition was canceled
    // and we didn't close the popup on composition start.
    if (
      !UrlbarPrefs.get("keepPanelOpenDuringImeComposition") &&
      (compositionState == UrlbarShared.COMPOSITION.COMPOSING ||
        (compositionState == UrlbarShared.COMPOSITION.CANCELED &&
          !compositionClosedPopup))
    ) {
      return;
    }

    // Don't autofill when the user is explicitly deleting content, pasting, or
    // undoing/redoing.
    const allowAutofill =
      (!UrlbarPrefs.get("keepPanelOpenDuringImeComposition") ||
        compositionState !== UrlbarShared.COMPOSITION.COMPOSING) &&
      !event.inputType?.startsWith("delete") &&
      !event.inputType?.startsWith("history") &&
      !UrlbarShared.isPasteEvent(event) &&
      this._maybeAutofillPlaceholder(value);

    this.startQuery({
      searchString: value,
      allowAutofill,
      resetSearchState: false,
      event,
    });
  }

  _on_selectionchange() {
    // Confirm placeholder as user text if it gets explicitly deselected. This
    // happens when the user wants to modify the autofilled text by either
    // clicking on it, or pressing HOME, END, RIGHT, …
    if (
      !this._applyingAutofill &&
      this._autofillPlaceholder &&
      this._autofillPlaceholder.value == this.value &&
      (this._autofillPlaceholder.selectionStart != this.selectionStart ||
        this._autofillPlaceholder.selectionEnd != this.selectionEnd)
    ) {
      this._autofillPlaceholder = null;
      this.overrideValue = this.value;
    }
  }

  _on_paste(event) {
    let originalPasteData = event.clipboardData.getData("text/plain");
    if (!originalPasteData) {
      return;
    }

    let oldValue = this.value;
    let oldStart = oldValue.substring(0, this.selectionStart);
    // If there is already non-whitespace content in the URL bar
    // preceding the pasted content, it's not necessary to check
    // protocols used by the pasted content:
    if (oldStart.trim()) {
      return;
    }
    let oldEnd = oldValue.substring(this.selectionEnd);

    const pasteData = UrlbarShared.sanitizeTextFromClipboard(
      originalPasteData,
      UrlbarContentUtils.getFixupPrimitives(originalPasteData, this.isPrivate)
    );

    if (originalPasteData != pasteData) {
      // Unfortunately we're not allowed to set the bits being pasted
      // so cancel this event:
      event.preventDefault();
      event.stopImmediatePropagation();

      const value = oldStart + pasteData + oldEnd;
      this.setValue(value, { valueIsTyped: true });
      this.overrideValue = value;

      // Since we prevent the default paste event, we have to ensure the
      // pageproxystate is updated. The paste event replaces the actual current
      // page's URL with user-typed content, so we should set pageproxystate to
      // invalid.
      if (this.getAttribute("pageproxystate") == "valid") {
        this.setPageProxyState("invalid");
      }
      this.toggleAttribute("usertyping", !!this._untrimmedValue);

      // Fix up cursor/selection:
      let newCursorPos = oldStart.length + pasteData.length;
      this.setSelectionRange(newCursorPos, newCursorPos);

      this.startQuery({
        searchString: this.value,
        allowAutofill: false,
        resetSearchState: false,
        event,
      });
    }
  }

  /**
   * Generate a UrlbarQueryContext from the current context.
   *
   * @param {object} [options]
   *   Optional params
   * @param {boolean} [options.allowAutofill]
   *   Whether autofill is enabled.
   * @param {string} [options.searchString]
   *   The string being searched.
   * @param {object} [options.event]
   *   The event triggering the query.
   * @returns {UrlbarQueryContext}
   *   The queryContext object.
   */
  #makeQueryContext({
    allowAutofill = true,
    searchString = null,
    event = null,
  } = {}) {
    // When we are in actions search mode we can show more results so
    // increase the limit.
    let maxResults;
    if (this.searchMode?.source == UrlbarShared.RESULT_SOURCE.ACTIONS) {
      maxResults = UNLIMITED_MAX_RESULTS;
    } else {
      maxResults = UrlbarPrefs.get("smartbar.maxResults");
    }
    let options = {
      allowAutofill,
      isPrivate: this.isPrivate,
      sapName: this.sapName,
      maxResults,
      searchString,
      excludeSponsoredResults: this.sapName === "smartbar",
      prohibitRemoteResults: !!(
        event &&
        UrlbarShared.isPasteEvent(event) &&
        UrlbarPrefs.get("maxCharsForSearchSuggestions") < event.data?.length
      ),
    };

    // Only add gBrowser-dependent properties if we're in a browser window.
    if (this.browserWindow.gBrowser) {
      options.userContextId = parseInt(
        this.browserWindow.gBrowser.selectedBrowser?.getAttribute(
          "usercontextid"
        ) ?? 0
      );
      options.tabGroup =
        this.browserWindow.gBrowser.selectedTab.group?.id ?? null;
      const currentPageSpec = this.browserWindow.gBrowser.currentURI?.spec;
      // currentURI is transiently null during a tab-drag docshell swap
      // (Bug 2025776); omit currentPage rather than passing "" which fails
      // UrlbarQueryContext validation.
      if (currentPageSpec) {
        options.currentPage = currentPageSpec;
      }
    }

    if (this.searchMode) {
      options.searchMode = this.searchMode;
      if (
        this.searchMode.source &&
        (!this.searchMode.engineName ||
          !UrlbarPrefs.get("unifiedSearchButton.historyInSearchMode"))
      ) {
        options.sources = [this.searchMode.source];
      }
    }

    return new lazy.UrlbarQueryContext(options);
  }

  /**
   * Handles scroll events from the urlbarView panel.
   *
   * Returns early if:
   * - the event does not come from the urlbarView panel
   * - CSS `animation-timeline: scroll()` is supported
   *
   * @param {Event} event
   */
  _on_scroll(event) {
    if (
      event.target !== this.view.panel ||
      CSS.supports("animation-timeline", "scroll()")
    ) {
      return;
    }
    this.#updatePanelScrollFade();
  }

  #updatePanelScrollFade() {
    // Only run animation if there is not already an animation request for
    // the current frame.
    if (this.#scrollAnimationId) {
      return;
    }
    this.#scrollAnimationId = window.requestAnimationFrame(() => {
      this.#scrollAnimationId = null;

      const { scrollTop, scrollHeight, clientHeight } = this.view.panel;
      const maxScroll = scrollHeight - clientHeight;
      const hasScrollOverflow = maxScroll > 0;
      const progress = hasScrollOverflow ? scrollTop / maxScroll : 0;
      this.view.panel.toggleAttribute("has-overflow", hasScrollOverflow);
      this.view.panel.style.setProperty(
        "--smartbar-view-scroll-progress",
        progress.toFixed(3)
      );
    });
  }

  _on_TabSelect() {
    super._on_TabSelect();

    // Update context chips to reflect the newly selected tab
    if (this.#isSidebarMode) {
      this.#updateContextChips();
    }
  }

  _on_TabAttrModified(event) {
    if (
      this.#isSidebarMode &&
      event.target == this.browserWindow.gBrowser.selectedTab &&
      (event.detail.changed.includes("image") ||
        event.detail.changed.includes("label"))
    ) {
      this.#updateContextChips();
    }
  }

  _on_keydown(event) {
    // If the resultMenu is open then let them handle any key events.
    if (this.view.isResultMenuOpen()) {
      return;
    }

    if (event.currentTarget == this.eventWindow) {
      // Tab/Shift+Tab/Escape on the smartbar action buttons goes through
      // a dedicated handler. We detect membership via a manual ancestor
      // walk so we work across shadow root boundaries regardless of mode.
      if (
        this.#isInsideContainer(
          event.composedTarget,
          this.smartbarButtonContainer
        )
      ) {
        this.#onActionButtonsKeyDown(event);
        return;
      }
    } else if (
      event.keyCode === KeyEvent.DOM_VK_RETURN &&
      (event.shiftKey || this.#smartbarAssistantIsGenerating)
    ) {
      event.preventDefault();
      return;
    } else if (!this.controller) {
      return;
    }

    super._on_keydown(event);
  }

  _on_compositionstart() {
    if (this.#compositionState == UrlbarShared.COMPOSITION.COMPOSING) {
      throw new Error("Trying to start a nested composition?");
    }
    this.#compositionState = UrlbarShared.COMPOSITION.COMPOSING;
    this.#compositionHadText = false;

    if (UrlbarPrefs.get("keepPanelOpenDuringImeComposition")) {
      return;
    }

    // Close the view. This will also stop searching.
    if (this.view.isOpen) {
      // We're closing the view, but we want to retain search mode if the
      // selected result was previewing it.
      if (this.searchMode) {
        // If we entered search mode with an empty string, clear overrideValue,
        // otherwise confirmSearchMode may try to set it as value.
        // This can happen for example if we entered search mode typing a
        // a partial engine domain and selecting a tab-to-search result.
        if (!this.value) {
          this.overrideValue = null;
        }
        this.confirmSearchMode();
      }
      this.#compositionClosedPopup = true;
      this.view.close();
    } else {
      this.#compositionClosedPopup = false;
    }
  }

  _on_compositionend(event) {
    if (this.#compositionState != UrlbarShared.COMPOSITION.COMPOSING) {
      throw new Error("Trying to stop a non existing composition?");
    }

    if (!UrlbarPrefs.get("keepPanelOpenDuringImeComposition")) {
      // Clear the selection and the cached result, since they refer to the
      // state before this composition. A new input even will be generated
      // after this.
      this.view.clearSelection();
      this._resultForCurrentValue = null;
    }

    // We can't yet retrieve the committed value from the editor, since it isn't
    // completely committed yet. We'll handle it at the next input event.
    this.#compositionState = event.data
      ? UrlbarShared.COMPOSITION.COMMIT
      : UrlbarShared.COMPOSITION.CANCELED;

    // Certain IMEs fire a spurious empty composition after each commit without
    // a subsequent input event. If this composition was empty throughout and it
    // closed the popup, reopen it directly since we can't rely on a following
    // input event.
    if (
      !event.data &&
      !this.#compositionHadText &&
      this.#compositionClosedPopup &&
      !UrlbarPrefs.get("keepPanelOpenDuringImeComposition")
    ) {
      this.#compositionState = UrlbarShared.COMPOSITION.NONE;
      this.#compositionClosedPopup = false;
      this.startQuery({ resetSearchState: false, event });
    }
  }

  /**
   * Handles dragover events for the input.
   *
   * @param {DragEvent} event
   */
  _on_dragover(event) {
    if (!getDroppableData(event)) {
      event.dataTransfer.dropEffect = "none";
    }
  }

  /**
   * Handles dropping of data on the input.
   *
   * @param {DragEvent} event
   */
  _on_drop(event) {
    let droppedItem = getDroppableData(event);
    let droppedURL = URL.isInstance(droppedItem)
      ? droppedItem.href
      : droppedItem;
    if (
      droppedURL &&
      droppedURL !== this.browserWindow.gBrowser.currentURI.spec
    ) {
      let principal = Services.droppedLinkHandler.getTriggeringPrincipal(event);
      this.value = droppedURL;
      this.setPageProxyState("invalid");
      this.focus();
      // To simplify tracking of events, register an initial event for event
      // telemetry, to replace the missing input event.
      let queryContext = this.#makeQueryContext({ searchString: droppedURL });
      this.parentController.setLastQueryContextCache(queryContext);
      this.controller.session.start(event, queryContext);
      this.handleNavigation({ triggeringPrincipal: principal });
    }
  }

  _on_customizationstarting() {
    this.incrementPopoverBlockerCount();
    this.blur();
  }

  _on_aftercustomization() {
    this.decrementPopoverBlockerCount();
    this.#updatePopoverAnchor();
  }

  uiDensityChanged() {
    if (this.#popoverBlockerCount) {
      return;
    }
    this.#updatePopoverAnchor();
  }

  /**
   * Updates the smartbar CTA button based on the type of the first result in
   * the given query context.
   *
   * @param {UrlbarResult} [firstResult] The first result received.
   */
  #updateSmartbarCTAButton(firstResult) {
    /** @type {SmartbarAction} */
    let detectedAction;
    if (!firstResult || !firstResult.heuristic) {
      detectedAction = this.value ? "chat" : DEFAULT_SMARTBAR_ACTION;
    } else {
      switch (firstResult.type) {
        case UrlbarShared.RESULT_TYPE.URL:
        case UrlbarShared.RESULT_TYPE.KEYWORD:
          detectedAction = "navigate";
          break;
        case UrlbarShared.RESULT_TYPE.AI_CHAT:
          detectedAction = "chat";
          break;
        case UrlbarShared.RESULT_TYPE.SEARCH:
          detectedAction = "search";
          break;
        default:
          detectedAction = DEFAULT_SMARTBAR_ACTION;
      }
    }
    // Always track the live guess, but only let it drive the button while the
    // user hasn't manually locked an action.
    this.#detectedIntent = detectedAction;
    if (!this.#smartbarActionLocked) {
      this.smartbarAction = detectedAction;
    }
    this.#updateGoGuardrail();
  }

  /**
   * Provides the current page url and context sites for current
   * smartbar state. Used for when a starter prompt is clicked
   * which lives outside of Smartbar.
   *
   * @returns {{ pageUrl: ?URL, contextWebsites: Array<ContextWebsite>}}
   */
  getCurrentContextData() {
    return {
      pageUrl: this.getContextPageUrl(),
      contextWebsites: this.getResolvedContextWebsites(),
    };
  }

  /**
   * Returns the page URL to associate with the next submitted message, or null
   * if the implicit current-tab chip has been removed.
   *
   * @returns {?URL}
   */
  getContextPageUrl() {
    if (!this.#isSidebarMode) {
      return null;
    }
    const currentTabUrl = lazy.getCurrentTabUrl(this.browserWindow);
    if (currentTabUrl?.spec == this.#removedImplicitTabUrl) {
      return null;
    }
    return URL.parse(currentTabUrl?.spec) ?? null;
  }

  /**
   * Returns the resolved, deduped list of context websites including the
   * implicit current-tab entry when in sidebar mode.
   *
   * @returns {ContextWebsite[]}
   */
  getResolvedContextWebsites() {
    /** @type {ContextWebsite[]} */
    const candidates = [...this.#contextWebsites];

    // Place the implicit current-tab website first (sidebar mode only) so the
    // "default" context is consistently visible and doesn't get pushed out by
    // explicit chips, unless the user has explicitly removed it.
    if (this.#isSidebarMode) {
      const tab = this.browserWindow.gBrowser?.selectedTab;
      const url = tab?.linkedBrowser.currentURI?.spec;
      if (url && url != this.#removedImplicitTabUrl) {
        candidates.unshift({
          type: "currentTab",
          url,
          label: tab.label || url,
          iconSrc: this.#resolveTabIconSrc(tab.image, url),
        });
      }
    }

    const seen = new Set();
    return candidates
      .filter(site => {
        const key = getContextMentionKey(site);
        return key && !seen.has(key) && seen.add(key);
      })
      .slice(0, MAX_CONTEXT_WEBSITES);
  }

  /**
   * Updates the website context chips shown in the Smartbar header.
   */
  #updateContextChips() {
    const finalWebsites = this.getResolvedContextWebsites();
    finalWebsites.forEach(site => this.#ensureWebsiteIcon(site));

    const container = this.#findWebsiteContextChipsContainer();
    if (container) {
      container.websites = finalWebsites;
      container.removable = true;
      container.hidden = !finalWebsites.length;
    }
  }

  /**
   * Public method to trigger context chip update.
   * Called when sidebar reopens to ensure chips reflect the current tab.
   */
  updateContextChips() {
    this.#updateContextChips();
  }

  /**
   * Returns the user-added context chips, excluding the
   * implicit current-tab chip, which is derived per tab.
   *
   * @returns {ContextWebsite[]}
   */
  get contextChips() {
    return this.#contextWebsites;
  }

  /**
   * Whether the user dismissed the implicit current-tab chip. Persisted with
   * the chips so the dismissal is restored per tab.
   *
   * @returns {boolean}
   */
  get removedImplicitContextChip() {
    return !!this.#removedImplicitTabUrl;
  }

  /**
   * Replaces the context chips with the saved ones during a tab-state restore and
   * re-renders. Does not emit the context-chips-change event, so re-applying
   * saved chips doesn't feed back into the tab state manager.
   *
   * @param {ContextWebsite[]} [chips] - The user-added chips to restore.
   * @param {boolean} [removedImplicitContextChip] - Restored dismissal of the
   *   implicit current-tab chip.
   */
  restoreContextChips(chips = [], removedImplicitContextChip = false) {
    this.#contextWebsites = [...chips];
    const currentTabUrl =
      this.browserWindow.gBrowser?.selectedTab?.linkedBrowser?.currentURI?.spec;
    this.#removedImplicitTabUrl = removedImplicitContextChip
      ? currentTabUrl
      : null;
    this.#updateContextChips();
  }

  /**
   * Resolves a tab favicon to a URL safe for use in both aiWindow.html and
   * aiChatContent.html. Only chrome: URLs are passed through; all others
   * (data:, moz-remote-image:, https:, etc.) fall back to page-icon: which
   * works in both the chrome process and the privileged about content process.
   *
   * @param {string} tabImage
   * @param {string} url
   * @returns {string}
   */
  #resolveTabIconSrc(tabImage, url) {
    return tabImage?.startsWith("chrome:")
      ? tabImage
      : UrlbarShared.getIconForUrl(url);
  }

  /**
   * Ensures a website context entry has an icon source, mutating it in place.
   *
   * @param {ContextWebsite} site
   */
  #ensureWebsiteIcon(site) {
    if (site.type == CONTEXT_MENTION_TYPE.TAB_GROUP || site.iconSrc) {
      return;
    }
    site.iconSrc = site.url ? UrlbarShared.getIconForUrl(site.url) : "";
  }

  // Cache the container reference to avoid repeated querySelector calls
  // since #updateContextChips runs on every navigation and context update.
  // Re-query if the cached element is disconnected to avoid stale references
  // during Smartbar lifecycle changes.
  #findWebsiteContextChipsContainer() {
    if (this.#websiteContextChipsContainer?.isConnected) {
      return this.#websiteContextChipsContainer;
    }

    this.#websiteContextChipsContainer = this.querySelector(
      ".smartbar-context-chips-header"
    );

    return this.#websiteContextChipsContainer;
  }

  get isSidebarMode() {
    return this.#isSidebarMode;
  }

  /**
   * @param {boolean} isSidebar
   */
  set isSidebarMode(isSidebar) {
    this.#isSidebarMode = !!isSidebar;
    this.#updateContextChips();
    // Mirror sidebar mode onto the model picker so its shared panel-list styles
    // (smartwindow-panel-list.css) pick up the sidebar inline margin.
    const modelSelect = this.querySelector("input-model-select");
    if (modelSelect) {
      modelSelect.sidebarMode = this.#isSidebarMode;
    }
  }

  /**
   * Add a tab or tab group to the context chips, once per mention key.
   *
   * @param {ContextWebsite} mention
   */
  addContextMention(mention) {
    const key = getContextMentionKey(mention);
    if (
      !key ||
      this.#contextWebsites.some(site => getContextMentionKey(site) == key)
    ) {
      return;
    }

    if (mention.url && this.#removedImplicitTabUrl == mention.url) {
      this.#removedImplicitTabUrl = null;
      this.#contextWebsites = [mention, ...this.#contextWebsites];
    } else {
      this.#contextWebsites = [...this.#contextWebsites, mention];
    }
    this.#updateContextChips();
    this.dispatchEvent(
      new CustomEvent("smartbar-context-chips-changed", {
        bubbles: true,
      })
    );
  }

  /**
   * Remove a context mention.
   *
   * @param {string} urlOrGroupId - Tab URL or tab group id
   */
  removeContextMention(urlOrGroupId) {
    const originalLength = this.#contextWebsites.length;
    this.#contextWebsites = this.#contextWebsites.filter(site =>
      site.type == CONTEXT_MENTION_TYPE.TAB_GROUP
        ? site.groupId != urlOrGroupId
        : site.url != urlOrGroupId
    );

    const isCurrentTab =
      this.#isSidebarMode &&
      this.browserWindow.gBrowser.selectedTab.linkedBrowser.currentURI?.spec ==
        urlOrGroupId;
    if (isCurrentTab) {
      this.#removedImplicitTabUrl = urlOrGroupId;
    }

    if (this.#contextWebsites.length !== originalLength || isCurrentTab) {
      this.#updateContextChips();
      this.dispatchEvent(
        new CustomEvent("smartbar-context-chips-changed", {
          bubbles: true,
        })
      );
    }
  }
}

/**
 * Tries to extract droppable data from a DND event.
 *
 * @param {DragEvent} event The DND event to examine.
 * @returns {URL|string|null}
 *          null if there's a security reason for which we should do nothing.
 *          A URL object if it's a value we can load.
 *          A string value otherwise.
 */
function getDroppableData(event) {
  let links;
  try {
    links = Services.droppedLinkHandler.dropLinks(event);
  } catch (ex) {
    // This is either an unexpected failure or a security exception; in either
    // case we should always return null.
    return null;
  }
  // The URL bar automatically handles inputs with newline characters,
  // so we can get away with treating text/x-moz-url flavours as text/plain.
  if (links[0]?.url) {
    event.preventDefault();
    let href = links[0].url;
    if (UrlbarShared.stripUnsafeProtocolOnPaste(href) != href) {
      // We may have stripped an unsafe protocol like javascript: and if so
      // there's no point in handling a partial drop.
      event.stopImmediatePropagation();
      return null;
    }

    // If this fails, checkLoadURIStrWithPrincipal would also fail,
    // as that's what it does with things that don't pass the IO
    // service's newURI constructor without fixup. It's conceivable we
    // may want to relax this check in the future (so e.g. www.foo.com
    // gets fixed up), but not right now.
    let url = URL.parse(href);
    if (url) {
      // If we succeed, try to pass security checks. If this works, return the
      // URL object. If the *security checks* fail, return null.
      try {
        let principal =
          Services.droppedLinkHandler.getTriggeringPrincipal(event);
        Services.scriptSecurityManager.checkLoadURIStrWithPrincipal(
          principal,
          url.href,
          Ci.nsIScriptSecurityManager.DISALLOW_INHERIT_PRINCIPAL
        );
        return url;
      } catch (ex) {
        return null;
      }
    }
    // We couldn't make a URL out of this. Continue on, and return text below.
  }
  // Handle as text.
  return event.dataTransfer.getData("text/plain");
}

customElements.define("moz-smartbar", SmartbarInput);
