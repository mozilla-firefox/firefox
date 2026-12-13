/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

import { html, nothing } from "chrome://global/content/vendor/lit.all.mjs";
import { MozLitElement } from "chrome://global/content/lit-utils.mjs";

/**
 * An error icon followed by an optional heading and a message.
 *
 * @property {?string} heading - What went wrong.
 * @property {?string} message - What to do next.
 */
export class WidgetErrorMessage extends MozLitElement {
  static properties = {
    heading: { type: String, fluent: true },
    message: { type: String, fluent: true },
  };

  constructor() {
    super();
    this.heading = null;
    this.message = null;
  }

  /**
   * @type {string} The heading and the message, as one sentence for screen
   *   readers.
   */
  get text() {
    return [this.heading, this.message].filter(Boolean).join(" ");
  }

  render() {
    return html`
      <link
        rel="stylesheet"
        href="chrome://browser/content/widgets/widget-error-message.css"
      />
      ${this.heading ? html`<p class="heading">${this.heading}</p>` : nothing}
      <p class="message">${this.message}</p>
    `;
  }
}

customElements.define("widget-error-message", WidgetErrorMessage);
