/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { html, ifDefined } from "chrome://global/content/vendor/lit.all.mjs";
import { MozLitElement } from "chrome://global/content/lit-utils.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/smartwindow-confirmation-card.mjs";

/**
 * A modal dialog holding a smartwindow-confirmation-card, placed as its
 * child. Components set the card's text, call open(), and listen for the
 * card's bubbling events:
 * - smartwindow-confirmation-card:confirm
 * - smartwindow-confirmation-card:cancel
 * The modal closes on either button or Escape.
 *
 * @property {string} labelL10nId - Fluent ID with an aria-label for the dialog.
 */
export class SmartWindowConfirmationModal extends MozLitElement {
  static properties = {
    labelL10nId: { type: String, attribute: "label-l10n-id" },
  };

  static queries = {
    dialog: "dialog",
  };

  async open() {
    await this.updateComplete;
    this.dialog.showModal();
    const card = this.querySelector("smartwindow-confirmation-card");
    await card?.updateComplete;
    card?.focus();
  }

  close() {
    this.dialog?.close();
  }

  render() {
    return html`
      <link
        rel="stylesheet"
        href="chrome://browser/content/aiwindow/components/smartwindow-confirmation-modal.css"
      />
      <dialog
        data-l10n-id=${ifDefined(this.labelL10nId)}
        data-l10n-attrs="aria-label"
        @smartwindow-confirmation-card:cancel=${this.close}
        @smartwindow-confirmation-card:confirm=${this.close}
      >
        <slot></slot>
      </dialog>
    `;
  }
}

customElements.define(
  "smartwindow-confirmation-modal",
  SmartWindowConfirmationModal
);
