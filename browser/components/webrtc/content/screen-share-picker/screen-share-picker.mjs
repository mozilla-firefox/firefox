/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { html } from "chrome://global/content/vendor/lit.all.mjs";
import { MozLitElement } from "chrome://global/content/lit-utils.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://global/content/elements/moz-button.mjs";

/**
 * Lets the user choose a tab, window or screen to share. Fires
 * "screen-share-picker:close" when the user asks to close the picker without
 * sharing.
 */
export class ScreenSharePicker extends MozLitElement {
  static properties = {
    // The host name of the site requesting to share the screen.
    host: { type: String },
  };

  #onClose() {
    this.dispatchEvent(new CustomEvent("screen-share-picker:close"));
  }

  render() {
    return html`
      <link
        rel="stylesheet"
        href="chrome://global/skin/design-system/text-and-typography.css"
      />
      <link
        rel="stylesheet"
        href="chrome://browser/content/webrtc/screen-share-picker.css"
      />
      <moz-button
        class="close-button"
        type="icon ghost"
        iconsrc="chrome://global/skin/icons/close.svg"
        data-l10n-id="screen-share-picker-close-button"
        @click=${this.#onClose}
      ></moz-button>
      <header>
        ${this.host
          ? html`<h2
              class="heading-xlarge"
              data-l10n-id="screen-share-picker-heading"
              data-l10n-args=${JSON.stringify({ host: this.host })}
            ></h2>`
          : ""}
        <p data-l10n-id="screen-share-picker-subheading"></p>
      </header>
    `;
  }
}
customElements.define("screen-share-picker", ScreenSharePicker);
