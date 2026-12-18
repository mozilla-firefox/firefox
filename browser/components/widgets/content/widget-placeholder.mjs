/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

import { html } from "chrome://global/content/vendor/lit.all.mjs";
import { MozLitElement } from "chrome://global/content/lit-utils.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://global/content/elements/moz-button.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/widgets/widget-error-message.mjs";

const STOP_ICON =
  "chrome://browser/content/aiwindow/assets/stop-generation.svg";
const RETRY_ICON = "chrome://global/skin/icons/reload.svg";
const SPARKLES_IMAGE = "chrome://browser/content/widgets/assets/sparkles.svg";

const { GENERATION_ERRORS } = ChromeUtils.importESModule(
  "moz-src:///browser/components/widgets/WidgetGenerator.sys.mjs"
);
const { CREATION_ERRORS } = ChromeUtils.importESModule(
  "moz-src:///browser/components/widgets/WidgetCreator.sys.mjs"
);

const ERROR_L10N_IDS = new Map([
  [GENERATION_ERRORS.BLOCKED, "widget-generation-error-blocked"],
  [GENERATION_ERRORS.AUTH, "widget-generation-error-auth"],
  [GENERATION_ERRORS.SERVICE, "widget-generation-error-service"],
  [GENERATION_ERRORS.RATE_LIMIT, "widget-generation-error-rate-limit"],
  [GENERATION_ERRORS.CAPACITY, "widget-generation-error-service"],
  [GENERATION_ERRORS.NETWORK, "widget-generation-error-network"],
  [GENERATION_ERRORS.OFFLINE, "widget-generation-error-offline"],
  [GENERATION_ERRORS.NO_FILES, "widget-generation-error-output"],
  [GENERATION_ERRORS.TOOL_ERROR, "widget-generation-error-output"],
  [GENERATION_ERRORS.TURN_LIMIT, "widget-generation-error-output"],
  [GENERATION_ERRORS.INVALID_MANIFEST, "widget-generation-error-output"],
  [GENERATION_ERRORS.MISSING_PAGE, "widget-generation-error-output"],
  [CREATION_ERRORS.INSTALL, "widget-generation-error-service"],
  [CREATION_ERRORS.READ, "widget-generation-error-service"],
]);

CSS.registerProperty({
  name: "--widget-placeholder-angle",
  syntax: "<angle>",
  inherits: false,
  initialValue: "0deg",
});

/**
 * Shows the prompt during widget creation and an error message on failure.
 * Sends `WidgetPlaceholder:Edit` from the cancel buttons to reopen the
 * composer with the prompt and `WidgetPlaceholder:Retry` to send the request
 * again.
 *
 * @property {string} prompt - The widget creation prompt.
 * @property {?string} error - An error code or `null` while creating the widget.
 */
export class WidgetPlaceholder extends MozLitElement {
  static properties = {
    prompt: { type: String },
    error: { type: String, reflect: true },
  };

  static queries = {
    errorMessage: "widget-error-message",
  };

  static shadowRootOptions = {
    ...MozLitElement.shadowRootOptions,
    delegatesFocus: true,
  };

  #hadFocus = false;
  #announcePending = false;

  constructor() {
    super();
    this.prompt = "";
    this.error = null;
  }

  willUpdate(changes) {
    super.willUpdate(changes);
    this.#hadFocus = !!this.renderRoot.activeElement;
    this.#announcePending =
      changes.has("error") && this.hasUpdated && !!this.error;
  }

  async updated() {
    if (this.#announcePending) {
      this.#announceError();
    }
    if (this.#hadFocus && !this.renderRoot.activeElement) {
      await this.updateComplete;
      this.focus();
    }
  }

  async #announceError() {
    let { errorMessage } = this;
    await document.l10n.translateElements([errorMessage]);
    let announcement = errorMessage.text;
    if (announcement) {
      this.ariaNotify(announcement, { priority: "high" });
    }
  }

  #dispatch(type) {
    this.dispatchEvent(new CustomEvent(type, { bubbles: true }));
  }

  #onEdit() {
    this.#dispatch("WidgetPlaceholder:Edit");
  }

  #onRetry() {
    this.#dispatch("WidgetPlaceholder:Retry");
  }

  creatingTemplate() {
    return html`
      <img class="sparkles" src=${SPARKLES_IMAGE} alt="" />
      <p class="prompt"><q>${this.prompt}</q></p>
      <moz-button
        class="cancel"
        type="icon muted"
        iconsrc=${STOP_ICON}
        data-l10n-id="widget-placeholder-cancel-button"
        @click=${this.#onEdit}
      ></moz-button>
    `;
  }

  actionsTemplate() {
    return html`<moz-button
        class="retry"
        type="primary"
        iconsrc=${RETRY_ICON}
        data-l10n-id="widget-placeholder-retry-button"
        @click=${this.#onRetry}
      ></moz-button>
      <moz-button
        class="dismiss"
        data-l10n-id="widget-placeholder-dismiss-button"
        @click=${this.#onEdit}
      ></moz-button>`;
  }

  errorTemplate() {
    return html`
      <widget-error-message
        data-l10n-id=${ERROR_L10N_IDS.get(this.error) ??
        "widget-generation-error-service"}
      ></widget-error-message>
      <div class="actions">${this.actionsTemplate()}</div>
    `;
  }

  render() {
    return html`
      <link
        rel="stylesheet"
        href="chrome://browser/content/widgets/widget-placeholder.css"
      />
      <div
        class="content"
        role="group"
        tabindex="0"
        data-l10n-id=${this.error
          ? "widget-placeholder-failed"
          : "widget-placeholder-building"}
      >
        ${this.error ? this.errorTemplate() : this.creatingTemplate()}
      </div>
    `;
  }
}

customElements.define("widget-placeholder", WidgetPlaceholder);
