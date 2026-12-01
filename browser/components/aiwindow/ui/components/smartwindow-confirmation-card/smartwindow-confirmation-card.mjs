/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { html } from "chrome://global/content/vendor/lit.all.mjs";
import { MozLitElement } from "chrome://global/content/lit-utils.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://global/content/elements/moz-button.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://global/content/elements/moz-button-group.mjs";

/**
 * A card asking the user to confirm an action. It does nothing itself, and
 * reports the choice with bubbling events:
 * - smartwindow-confirmation-card:confirm
 * - smartwindow-confirmation-card:cancel
 *
 * @property {string} headingL10nId - Fluent ID for the heading.
 * @property {string} messageL10nId - Fluent ID for the message.
 * @property {string} confirmL10nId - Fluent ID for the confirm button's label.
 * @property {string} cancelL10nId - Fluent ID for the cancel button's label.
 */
export class SmartWindowConfirmationCard extends MozLitElement {
  static properties = {
    headingL10nId: { type: String, attribute: "heading-l10n-id" },
    messageL10nId: { type: String, attribute: "message-l10n-id" },
    confirmL10nId: { type: String, attribute: "confirm-l10n-id" },
    cancelL10nId: { type: String, attribute: "cancel-l10n-id" },
  };

  static queries = {
    cancelButton: ".cancel-button",
  };

  constructor() {
    super();
    this.headingL10nId = "";
    this.messageL10nId = "";
    this.confirmL10nId = "";
    this.cancelL10nId = "smartwindow-confirmation-cancel";
  }

  // Focus Cancel because pressing Enter right after the modal opens should
  // never confirm by accident.
  focus() {
    this.cancelButton.focus();
  }

  #dispatch(eventName) {
    this.dispatchEvent(
      new CustomEvent(`smartwindow-confirmation-card:${eventName}`, {
        bubbles: true,
        composed: true,
      })
    );
  }

  render() {
    return html`
      <link
        rel="stylesheet"
        href="chrome://browser/content/aiwindow/components/smartwindow-confirmation-card.css"
      />
      <h2 data-l10n-id=${this.headingL10nId}></h2>
      <p data-l10n-id=${this.messageL10nId}></p>
      <moz-button-group>
        <moz-button
          class="cancel-button"
          type="ghost"
          data-l10n-id=${this.cancelL10nId}
          @click=${() => this.#dispatch("cancel")}
        ></moz-button>
        <moz-button
          class="confirm-button"
          type="primary"
          data-l10n-id=${this.confirmL10nId}
          @click=${() => this.#dispatch("confirm")}
        ></moz-button>
      </moz-button-group>
    `;
  }
}

customElements.define(
  "smartwindow-confirmation-card",
  SmartWindowConfirmationCard
);
