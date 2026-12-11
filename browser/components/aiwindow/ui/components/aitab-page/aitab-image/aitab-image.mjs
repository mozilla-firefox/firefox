/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { html, nothing } from "chrome://global/content/vendor/lit.all.mjs";
import { MozLitElement } from "chrome://global/content/lit-utils.mjs";

/**
 * Images are 16:9 and reserve their space while loading. Nothing renders
 * without a src or once loading fails, and a failure sets the `failed` custom
 * state so containers can drop the space they keep for the image. The `error`
 * event of the image inside is fired again on this element. Images load
 * eagerly, so a failure changes the layout before the reader scrolls to it.
 *
 * @property {string} src - Image URL.
 * @property {string} alt - Alternative text; empty marks the image decorative.
 */
export class AITabImage extends MozLitElement {
  #internals = this.attachInternals();

  static properties = {
    src: { type: String },
    alt: { type: String },
    failed: { type: Boolean, state: true },
  };

  constructor() {
    super();
    this.src = "";
    this.alt = "";
    this.failed = false;
  }

  willUpdate(changedProperties) {
    if (changedProperties.has("src")) {
      this.failed = false;
    }
    if (this.failed) {
      this.#internals.states.add("failed");
    } else {
      this.#internals.states.delete("failed");
    }
  }

  #onError() {
    this.failed = true;
    this.dispatchEvent(new Event("error"));
  }

  render() {
    if (!this.src || this.failed) {
      return nothing;
    }

    return html`
      <link
        rel="stylesheet"
        href="chrome://browser/content/aiwindow/components/aitab-image.css"
      />
      <div class="aitab-image">
        <img
          class="aitab-image-img"
          src=${this.src}
          alt=${this.alt ?? ""}
          @error=${this.#onError}
        />
      </div>
    `;
  }
}

customElements.define("aitab-image", AITabImage);
