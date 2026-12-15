/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { html } from "chrome://global/content/vendor/lit.all.mjs";
import { MozMessageBar } from "chrome://global/content/elements/moz-message-bar.mjs";

/**
 * A message bar docked under the PDF viewer toolbar, with Kit in place of the
 * type icon.
 *
 * @tagname pdf-default-info-bar
 */
export class PdfDefaultInfoBar extends MozMessageBar {
  iconTemplate() {
    return html`
      <div class="kit-container">
        <img
          class="kit"
          src="chrome://global/skin/illustrations/kit-curious.svg"
          alt=""
        />
      </div>
    `;
  }

  render() {
    return html`
      ${super.render()}
      <link
        rel="stylesheet"
        href="chrome://global/content/pdf-default-info-bar.css"
      />
    `;
  }
}

customElements.define("pdf-default-info-bar", PdfDefaultInfoBar);
