/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import {
  html,
  ifDefined,
  nothing,
  render,
  repeat,
} from "chrome://global/content/vendor/lit.all.mjs";
import { SidebarPage } from "chrome://browser/content/sidebar/sidebar-page.mjs";
import {
  COMPOSER_ERROR_L10N_IDS,
  SUBMIT_ICON,
} from "chrome://browser/content/widgets/widget-composer.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/widgets/moz-widget.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/widgets/widget-placeholder.mjs";

const CUSTOM_WIDGETS_SUPPORT_PAGE = "firefox-custom-widgets";
const CUSTOM_WIDGETS_FEEDBACK_URL =
  "https://connect.mozilla.org/t5/discussions/build-your-own-widgets-in-firefox-labs/td-p/151178";

const DELETE_DIALOG_URL =
  "chrome://browser/content/widgets/delete-widget-dialog.xhtml";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  AuthenticationController:
    "moz-src:///browser/components/widgets/AuthenticationController.sys.mjs",
  E10SUtils: "resource://gre/modules/E10SUtils.sys.mjs",
  WidgetsController:
    "moz-src:///browser/components/widgets/WidgetsController.sys.mjs",
});

const weekdayFormat = new Services.intl.DateTimeFormat(undefined, {
  weekday: "narrow",
  timeZone: "UTC",
});
const numberFormat = new Services.intl.NumberFormat();

// 6 September 2026 is a Sunday, the first column of the calendar.
const CALENDAR_WEEKDAYS = Array.from({ length: 7 }, (_, i) =>
  weekdayFormat.format(Date.UTC(2026, 8, 6 + i))
);
const CALENDAR_DAYS = Array.from({ length: 30 }, (_, i) => i + 1);

function calendarDayState(day) {
  if (day >= 20 && day <= 23) {
    return "done";
  }
  if (day == 24) {
    return "today";
  }
  return day > 24 ? "upcoming" : "";
}

/**
 * The widgets sidebar panel.
 */
export class SidebarWidgetStudio extends SidebarPage {
  static properties = {
    composing: { type: Boolean, state: true },
    editing: { type: Object, state: true },
    focusedWidgetId: { type: String, state: true },
  };

  static shadowRootOptions = {
    ...SidebarPage.shadowRootOptions,
    delegatesFocus: true,
  };

  static queries = {
    composeButton: "#compose-button",
    composer: "widget-composer",
    homepageEmptyState: '.empty-state[data-group="homepage"]',
    placeholder: "widget-placeholder",
    sidebarEmptyState: '.empty-state[data-group="sidebar"]',
    signInButton: "#sign-in-button",
  };

  // The more button and its menu live in the shared sidebar header, not in
  // this page's shadow root, and are undefined while the page is disconnected.
  menuButton;
  menu;

  authentication = new lazy.AuthenticationController(this);
  widgets = new lazy.WidgetsController(this);

  #hadFocus = false;
  #movingFocus = 0;
  #focusNewPlaceholder = false;
  #focusWhenStatusKnown = false;
  /** @type {?Promise<?string>} */
  #creation = null;
  /** @type {?{prompt: string, error: string, widgetId: ?string}} */
  #seenFailure = null;
  /** @type {?{prompt: string, error: string, widgetId: ?string}} */
  #filledFailure = null;
  /** @type {?{prompt: string, widgetId: ?string}} */
  #pendingPrompt = null;

  constructor() {
    super();
    this.composing = true;
    this.editing = null;
    this.focusedWidgetId = null;
  }

  connectedCallback() {
    super.connectedCallback();
    this.composing = !this.widgets.generating && !this.#placeholderFailure;
    this.#mountHeaderMenu();
    this.addSidebarFocusedListeners();
    this.addEventListener("focusin", this.#onFocusIn);
    this.addEventListener("focusout", this.#onFocusOut);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.#unmountHeaderMenu();
    this.removeSidebarFocusedListeners();
    this.removeEventListener("focusin", this.#onFocusIn);
    this.removeEventListener("focusout", this.#onFocusOut);
  }

  #onFocusIn = event => {
    this.focusedWidgetId =
      event.target.closest("[widget-id]")?.getAttribute("widget-id") ?? null;
  };

  #onFocusOut = event => {
    if (!event.relatedTarget) {
      this.focusedWidgetId = null;
    }
  };

  #cardFor(widget) {
    return this.querySelector(
      `moz-widget[widget-id="${CSS.escape(widget.id)}"]`
    );
  }

  #groupCard(group) {
    return this.renderRoot.querySelector(
      `.widget-group[data-group="${group}"]`
    );
  }

  async #openGroup(group) {
    let card = this.#groupCard(group);
    if (!card) {
      return;
    }
    card.expanded = true;
    await card.updateComplete;
  }

  #onGroupToggle(event) {
    let { group } = event.currentTarget.dataset;
    let { expanded } = event.currentTarget;
    let groups = this.widgets.expandedGroups;
    if (groups.includes(group) == expanded) {
      return;
    }
    this.widgets.expandedGroups = expanded
      ? [...groups, group]
      : groups.filter(other => other != group);
  }

  // Focus stays in the group the widget leaves, on the widget that takes its
  // place, so moving several widgets in a row doesn't jump between groups.
  #nextInGroup(widget) {
    let list = this.widgets.all.filter(w => w.enabled == widget.enabled);
    let index = list.findIndex(({ id }) => id == widget.id);
    return list[index + 1] ?? list[index - 1];
  }

  async #focusGroupHeading(group) {
    let card = this.#groupCard(group);
    await card.updateComplete;
    card.summaryEl.focus();
  }

  async #addToHomepage(widget) {
    this.#movingFocus++;
    try {
      let next = this.#nextInGroup(widget);
      widget.enabled = true;
      Glean.customWidgets.moveToNewtab.record();
      await this.updateComplete;
      if (!next || !(await this.#focusWidget(next.id))) {
        await this.#focusGroupHeading("sidebar");
      }
    } finally {
      this.#movingFocus--;
    }
  }

  async #focusMoveToSidebarButton(widget) {
    let card = this.#cardFor(widget);
    await card?.updateComplete;
    let button = card?.querySelector(".move-to-sidebar-button");
    if (!button) {
      return false;
    }
    await button.updateComplete;
    button.focus();
    return true;
  }

  async #moveToSidebar(widget) {
    this.#movingFocus++;
    try {
      let next = this.#nextInGroup(widget);
      widget.enabled = false;
      Glean.customWidgets.moveToSidebar.record();
      await this.updateComplete;
      if (!next || !(await this.#focusMoveToSidebarButton(next))) {
        await this.#focusGroupHeading("homepage");
      }
    } finally {
      this.#movingFocus--;
    }
  }

  #collapsedHeaderTemplate(widget) {
    if (!widget.enabled) {
      return nothing;
    }
    return html`<moz-widget-header
      slot="header"
      .title=${widget.name}
      data-l10n-id="widget-studio-card-menu-button"
      data-l10n-args=${JSON.stringify({ name: widget.name })}
    >
      <moz-button
        slot="trailing"
        class="move-to-sidebar-button"
        data-l10n-id="widget-studio-move-to-sidebar-button"
        data-l10n-args=${JSON.stringify({ name: widget.name })}
        @click=${() => this.#moveToSidebar(widget)}
      ></moz-button>
    </moz-widget-header>`;
  }

  async #deleteWidget(widget) {
    let params = { name: widget.name, accepted: false };
    await this.topWindow.gDialogBox.open(DELETE_DIALOG_URL, params);
    if (!params.accepted) {
      return;
    }
    if (this.widgets.widgetId == widget.id) {
      this.widgets.cancel();
    }
    await this.widgets.delete(widget.id);
    await this.updateComplete;
    this.handleSidebarFocusedEvent();
  }

  #moveMenuItemTemplate(widget) {
    if (widget.enabled) {
      return html`<panel-item
        no-icon
        data-l10n-id="widget-studio-card-menu-move-to-sidebar"
        @click=${() => this.#moveToSidebar(widget)}
      ></panel-item>`;
    }
    return html`<panel-item
      no-icon
      data-l10n-id="widget-studio-card-menu-move-to-homepage"
      @click=${() => this.#addToHomepage(widget)}
    ></panel-item>`;
  }

  #editMenuItemTemplate(widget) {
    if (!this.authentication.authenticated) {
      return nothing;
    }
    return html`<panel-item
      no-icon
      data-l10n-id="widget-studio-card-menu-edit"
      ?disabled=${this.#editBlocked}
      @click=${() => this.#editWidget(widget)}
    ></panel-item>`;
  }

  #cardMenuTemplate(widget) {
    return html`<panel-list slot="menu">
      ${this.#editMenuItemTemplate(widget)}
      ${this.#moveMenuItemTemplate(widget)}
      <panel-item
        no-icon
        data-l10n-id="widget-studio-card-menu-delete"
        @click=${() => this.#deleteWidget(widget)}
      ></panel-item>
    </panel-list>`;
  }

  #showsActions(widget) {
    return !widget.enabled && widget.id == this.focusedWidgetId;
  }

  #cardActionsTemplate(widget) {
    if (!this.#showsActions(widget)) {
      return nothing;
    }
    // Clicks focus this wrapper which keeps the buttons shown.
    return html`<div
      class="card-actions"
      slot="sidebar"
      tabindex="-1"
      widget-id=${widget.id}
    >
      <moz-button
        class="add-to-homepage-button"
        type="primary"
        iconsrc="chrome://global/skin/icons/plus.svg"
        data-l10n-id="widget-studio-move-to-homepage-button"
        data-l10n-args=${JSON.stringify({ name: widget.name })}
        @click=${() => this.#addToHomepage(widget)}
      ></moz-button>
      ${this.#editButtonTemplate(widget)}
    </div>`;
  }

  #editButtonTemplate(widget) {
    if (!this.authentication.authenticated) {
      return nothing;
    }
    return html`<moz-button
      class="edit-widget-button"
      type="muted"
      iconsrc="chrome://global/skin/icons/edit-outline.svg"
      data-l10n-id="widget-studio-edit-widget-button"
      data-l10n-args=${JSON.stringify({ name: widget.name })}
      ?disabled=${this.#editBlocked}
      @click=${() => this.#editWidget(widget)}
    ></moz-button>`;
  }

  get #focusTarget() {
    return (
      this.composer ??
      this.placeholder ??
      this.composeButton ??
      this.signInButton
    );
  }

  async handleSidebarFocusedEvent() {
    if (this.authentication.isStatusPending) {
      this.#focusWhenStatusKnown = true;
      return;
    }
    let target = this.#focusTarget;
    // moz-button ignores focus() until it has rendered.
    await target?.updateComplete;
    target?.focus();
  }

  willUpdate(changes) {
    super.willUpdate(changes);
    this.#hadFocus = this.#focusIsInside();
    this.#showComposerFailure();
    if (
      this.editing &&
      (!this.authentication.authenticated ||
        !this.widgets.all.some(({ id }) => id == this.editing.id))
    ) {
      this.editing = null;
    }
  }

  /**
   * Reopens the composer with the prompt of a request that failed with an
   * error the composer shows, once per failure.
   */
  #showComposerFailure() {
    let failure = this.widgets.failed;
    if (failure == this.#seenFailure) {
      return;
    }
    this.#seenFailure = failure;
    if (!this.#composerFailure || this.#hasDraft) {
      return;
    }
    this.#filledFailure = failure;
    let widget = this.widgets.all.find(({ id }) => id == failure.widgetId);
    this.editing = widget ? { id: widget.id, name: widget.name } : null;
    this.composing = true;
    this.#pendingPrompt = failure;
  }

  /**
   * Fills the reopened composer with the failed prompt and announces its
   * error when focus stays outside the composer. A focused text field reads
   * the error from its description.
   */
  #fillPendingPrompt() {
    let { composer } = this;
    if (!this.#pendingPrompt || !composer) {
      return;
    }
    let request = this.#pendingPrompt;
    this.#pendingPrompt = null;
    composer.value = request.prompt;
    composer.edited = true;
    if (!this.#hadFocus || this.#focusIsInside()) {
      composer.announceError();
    }
  }

  update(changes) {
    super.update(changes);
    // Browsers in the light DOM can open pickers and keep their content
    // when moved with moveBefore().
    let slotted = this.renderSlotted();
    render(slotted, this, { host: this });
  }

  #focusIsInside() {
    let { activeElement } = this.ownerDocument;
    return (
      this.ownerDocument.hasFocus() &&
      this.contains(activeElement) &&
      activeElement.checkVisibility()
    );
  }

  get #finishedCreation() {
    if (this.widgets.generating) {
      return null;
    }
    return this.#creation;
  }

  async updated() {
    this.#fillPendingPrompt();
    if (this.#focusWhenStatusKnown && !this.authentication.isStatusPending) {
      this.#focusWhenStatusKnown = false;
      await this.handleSidebarFocusedEvent();
      return;
    }
    let creation = this.#finishedCreation;
    if (this.#focusNewPlaceholder) {
      this.#focusNewPlaceholder = false;
      let { placeholder } = this;
      await placeholder.updateComplete;
      placeholder.focus();
    } else if (this.#hadFocus && !this.#movingFocus) {
      await Promise.all(
        [
          ...this.querySelectorAll("moz-widget"),
          ...this.renderRoot.querySelectorAll(".widget-group"),
        ].map(card => card.updateComplete)
      );
      if (this.#focusIsInside()) {
        return;
      }
      let widgetId = await creation;
      if (widgetId && (await this.#focusWidget(widgetId))) {
        return;
      }
      this.handleSidebarFocusedEvent();
    }
  }

  async #focusWidget(widgetId) {
    let card = this.#cardFor({ id: widgetId });
    await card?.updateComplete;
    if (!card?.frame || !card.checkVisibility()) {
      return false;
    }
    card.frame.focus();
    return true;
  }

  #mountHeaderMenu() {
    if (this.menuButton) {
      return;
    }

    let doc = this.topWindow.document;
    this.menu = doc.createElement("panel-list");
    this.menu.id = "widget-studio-menu";
    this.menu.slot = "actions";

    let shareFeedback = doc.createElement("panel-item");
    shareFeedback.setAttribute("no-icon", "");
    doc.l10n.setAttributes(shareFeedback, "widget-studio-menu-share-feedback");
    shareFeedback.addEventListener("click", () => {
      Glean.customWidgets.menuClick.record({ item: "share_feedback" });
      this.#openUrl(CUSTOM_WIDGETS_FEEDBACK_URL);
    });

    let about = doc.createElement("panel-item");
    about.setAttribute("no-icon", "");
    doc.l10n.setAttributes(about, "widget-studio-menu-about");
    about.addEventListener("click", () => {
      Glean.customWidgets.menuClick.record({ item: "about" });
      this.#openSupportPage();
    });
    this.menu.append(shareFeedback, about);

    this.menuButton = doc.createElement("moz-button");
    this.menuButton.slot = "actions";
    this.menuButton.setAttribute("type", "ghost icon");
    this.menuButton.setAttribute(
      "iconsrc",
      "chrome://global/skin/icons/more.svg"
    );
    this.menuButton.setAttribute("menuid", this.menu.id);
    doc.l10n.setAttributes(this.menuButton, "sidebar-options-menu-button");

    this.sidebarController.panelHeader.append(this.menuButton, this.menu);
  }

  #unmountHeaderMenu() {
    if (!this.menu) {
      return;
    }

    this.menu.hide(null, { force: true });
    this.menuButton.remove();
    this.menu.remove();
    this.menuButton = undefined;
    this.menu = undefined;
  }

  async #openComposer() {
    this.composing = true;
    await this.updateComplete;
    this.composer.focus();
  }

  #closeComposer() {
    this.#dismissComposerFailure();
    this.composing = false;
    this.editing = null;
  }

  #dismissComposerFailure() {
    if (this.#shownComposerFailure) {
      this.widgets.dismiss();
    }
  }

  #create(event) {
    this.composing = false;
    this.editing = null;
    return this.#startCreation(event.detail);
  }

  #retry() {
    return this.#startCreation(this.widgets.failed);
  }

  /**
   * Creates a widget, or updates one, from a request.
   *
   * @param {object} request
   * @param {string} request.prompt - The user's description of the widget.
   * @param {?string} request.widgetId - The id of the widget to update.
   */
  async #startCreation(request) {
    this.#focusNewPlaceholder = true;
    let creation = this.widgets.create(request.prompt, request.widgetId);
    if (request.widgetId == null) {
      creation = creation.then(async id => {
        if (id) {
          await this.#openGroup("sidebar");
        }
        return id;
      });
    }
    this.#creation = creation;
    await this.#creation;
    await this.updateComplete;
    this.#creation = null;
  }

  get #hasDraft() {
    return (
      this.composing && this.composer?.edited && !!this.composer.value.trim()
    );
  }

  async #editWidget(widget) {
    this.#dismissComposerFailure();
    this.editing = { id: widget.id, name: widget.name };
    this.composing = true;
    await this.updateComplete;
    this.composer.focus();
  }

  #removeEditedWidget() {
    this.editing = null;
  }

  async #editPrompt(event) {
    let placeholder = event.target;
    let widgetId = this.widgets.failed?.widgetId ?? this.widgets.widgetId;
    let widget = this.widgets.all.find(({ id }) => id == widgetId);
    if (placeholder.error) {
      this.widgets.dismiss();
    } else {
      this.widgets.cancel();
    }
    let draft = this.#hasDraft;
    if (!draft && widget) {
      this.editing = { id: widget.id, name: widget.name };
    }
    this.composing = true;
    await this.updateComplete;
    let { composer } = this;
    if (composer) {
      if (!draft) {
        composer.value = placeholder.prompt;
        composer.edited = true;
      }
      composer.focus();
    }
  }

  #sizeOf(widget) {
    // The sidebar does not support small widgets.
    if (widget.size == "small") {
      return "medium";
    }
    return widget.size;
  }

  widgetCardTemplate(widget) {
    return html`<moz-widget
        slot=${widget.enabled ? "homepage" : "sidebar"}
        widget-id=${widget.id}
        .title=${widget.name}
        data-l10n-id="widget-studio-card-menu-button"
        data-l10n-args=${JSON.stringify({ name: widget.name })}
        remote-type=${lazy.E10SUtils.EXTENSION_REMOTE_TYPE}
        group-id=${ifDefined(
          WebExtensionPolicy.getByID(widget.id)?.browsingContextGroupId
        )}
        src=${widget.src}
        size=${this.#sizeOf(widget)}
        ?collapsed=${widget.enabled}
        ?selected=${this.#showsActions(widget)}
        >${this.#collapsedHeaderTemplate(widget)}${this.#cardMenuTemplate(
          widget
        )}</moz-widget
      >
      ${this.#cardActionsTemplate(widget)}`;
  }

  get #shownWidgets() {
    let updating = this.#placeholderFailure?.widgetId ?? this.widgets.widgetId;
    return this.widgets.all.filter(widget => widget.id != updating);
  }

  groupTemplate(group, l10nId, enabled) {
    let count = this.widgets.all.filter(w => w.enabled == enabled).length;
    return html`<moz-card
      class="widget-group"
      data-group=${group}
      type="accordion"
      .expanded=${this.widgets.expandedGroups.includes(group)}
      @toggle=${this.#onGroupToggle}
      data-l10n-id=${l10nId}
      data-l10n-args=${JSON.stringify({ count })}
    >
      <div class="widget-list"><slot name=${group}></slot></div>
      ${count ? nothing : this.emptyStateTemplate(group)}
    </moz-card>`;
  }

  emptyStateTemplate(group) {
    return html`<section class="empty-state" data-group=${group}>
      <img
        src="chrome://browser/content/widgets/kit-sleep-inactive.svg"
        alt=""
      />
      <h2
        data-l10n-id=${group == "homepage"
          ? "widget-studio-empty-title"
          : "widget-studio-sidebar-empty-title"}
      ></h2>
      <p
        data-l10n-id=${group == "homepage"
          ? "widget-studio-empty-description"
          : "widget-studio-sidebar-empty-description"}
      ></p>
    </section>`;
  }

  cardsTemplate() {
    return repeat(
      this.#shownWidgets,
      widget => widget.id,
      widget => this.widgetCardTemplate(widget)
    );
  }

  placeholderTemplate() {
    let widget = { prompt: this.widgets.prompt, error: null };
    if (!this.widgets.generating) {
      widget = this.#placeholderFailure;
    }
    if (!widget) {
      return nothing;
    }
    return html`<widget-placeholder
      .prompt=${widget.prompt}
      .error=${widget.error}
      @WidgetPlaceholder:Edit=${this.#editPrompt}
      @WidgetPlaceholder:Retry=${this.#retry}
    ></widget-placeholder>`;
  }

  #openLearnMore(e) {
    e.preventDefault();
    this.#openUrl(e.currentTarget.href);
  }

  #openUrl(url) {
    this.topWindow.openTrustedLinkIn(url, "tab");
  }

  #openSupportPage() {
    this.#openUrl(
      Services.urlFormatter.formatURLPref("app.support.baseURL") +
        CUSTOM_WIDGETS_SUPPORT_PAGE
    );
  }

  #signInButtonTemplate() {
    return html`<moz-button
      id="sign-in-button"
      type="primary"
      data-l10n-id="widget-studio-sign-in-button"
      ?disabled=${this.authentication.pending}
      @click=${() => this.authentication.signIn()}
    ></moz-button>`;
  }

  get #signedOut() {
    return (
      !this.authentication.isStatusPending && !this.authentication.authenticated
    );
  }

  signInTemplate() {
    if (!this.#signedOut || this.widgets.all.length) {
      return nothing;
    }
    return html`<section id="sign-in-prompt">
      <h1 id="sign-in-title" data-l10n-id="widget-studio-sign-in-title"></h1>
      <p
        id="sign-in-description"
        data-l10n-id="widget-studio-sign-in-description"
      ></p>
      <div id="sign-in-actions">
        <a
          id="sign-in-learn-more"
          is="moz-support-link"
          support-page=${CUSTOM_WIDGETS_SUPPORT_PAGE}
          @click=${this.#openLearnMore}
        ></a>
        ${this.#signInButtonTemplate()}
      </div>
      <p
        id="sign-in-example-heading"
        data-l10n-id="widget-studio-sign-in-example-heading"
      ></p>
      <div id="sign-in-example-prompt" aria-hidden="true">
        <img
          src="chrome://browser/content/aiwindow/assets/new-chat.svg"
          alt=""
        />
        <span data-l10n-id="widget-studio-sign-in-example-prompt"></span>
      </div>
      <div id="sign-in-illustration" aria-hidden="true">
        <svg id="sign-in-frame"><rect /></svg>
        <div id="sign-in-calendar">
          <strong
            data-l10n-id="widget-studio-sign-in-calendar-title"
            data-l10n-args='{"days": 4}'
          ></strong>
          <span data-l10n-id="widget-studio-sign-in-calendar-period"></span>
          <div id="sign-in-calendar-weekdays">
            ${CALENDAR_WEEKDAYS.map(letter => html`<span>${letter}</span>`)}
          </div>
          <div id="sign-in-calendar-days">
            ${CALENDAR_DAYS.map(
              day =>
                html`<span data-state=${calendarDayState(day)}
                  >${numberFormat.format(day)}</span
                >`
            )}
          </div>
        </div>
      </div>
      <img
        id="sign-in-kit"
        src="chrome://browser/content/widgets/kit-sparkle-ai.svg"
        alt=""
      />
    </section>`;
  }

  signInMessageTemplate() {
    if (!this.#signedOut || !this.widgets.all.length) {
      return nothing;
    }
    return html`<div
      id="sign-in-message"
      role="group"
      aria-labelledby="sign-in-message-text"
    >
      <p
        id="sign-in-message-text"
        data-l10n-id="widget-studio-signed-out-message"
      ></p>
      ${this.#signInButtonTemplate()}
    </div>`;
  }

  /**
   * @type {?{prompt: string, error: string, widgetId: ?string}} The last
   *   failure whose error the composer shows, or null.
   */
  get #composerFailure() {
    let failure = this.widgets.failed;
    return COMPOSER_ERROR_L10N_IDS.has(failure?.error) ? failure : null;
  }

  /**
   * @type {?{prompt: string, error: string, widgetId: ?string}} The last
   *   failure when the placeholder shows its error, or null.
   */
  get #placeholderFailure() {
    let failure = this.widgets.failed;
    if (!failure || this.#composerFailure) {
      return null;
    }
    return failure;
  }

  /**
   * @type {?{prompt: string, error: string, widgetId: ?string}} The last
   *   failure whose error this sidebar's composer shows with the failed
   *   prompt, or null.
   */
  get #shownComposerFailure() {
    let failure = this.#composerFailure;
    return failure && failure == this.#filledFailure ? failure : null;
  }

  get #showsPlaceholder() {
    return this.widgets.generating || !!this.#placeholderFailure;
  }

  get #showsGroups() {
    return !!this.widgets.all.length || this.authentication.authenticated;
  }

  get #editBlocked() {
    return this.#showsPlaceholder || !!this.editing;
  }

  composerTemplate() {
    if (!this.authentication.authenticated) {
      return nothing;
    }
    if (this.composing) {
      return html`<widget-composer
        autofocus
        .widget=${this.editing}
        .error=${this.#shownComposerFailure?.error ?? null}
        .submitDisabled=${this.#showsPlaceholder}
        .hideExamples=${!!this.widgets.all.length}
        @WidgetComposer:ClearError=${this.#dismissComposerFailure}
        @WidgetComposer:Dismiss=${this.#closeComposer}
        @WidgetComposer:RemoveWidget=${this.#removeEditedWidget}
        @WidgetComposer:Submit=${this.#create}
      ></widget-composer>`;
    }
    if (this.#placeholderFailure) {
      return nothing;
    }
    return html`<moz-button
      id="compose-button"
      iconsrc=${SUBMIT_ICON}
      data-l10n-id="widget-studio-compose-button"
      ?disabled=${this.widgets.generating}
      @click=${this.#openComposer}
    ></moz-button>`;
  }

  renderSlotted() {
    return html`${this.cardsTemplate()}`;
  }

  render() {
    return html`<link
        rel="stylesheet"
        href="chrome://browser/content/widgets/sidebar-widget-studio.css"
      />
      ${this.signInTemplate()}
      <div class="widgets" ?hidden=${!this.#showsGroups}>
        ${this.#showsGroups
          ? html`${this.groupTemplate(
              "sidebar",
              "widget-studio-group-sidebar",
              false
            )}
            ${this.groupTemplate(
              "homepage",
              "widget-studio-group-homepage",
              true
            )}`
          : nothing}
      </div>
      ${this.placeholderTemplate()} ${this.composerTemplate()}
      ${this.signInMessageTemplate()}`;
  }
}

customElements.define("sidebar-widget-studio", SidebarWidgetStudio);
