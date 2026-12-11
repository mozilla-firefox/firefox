/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import {
  classMap,
  html,
  nothing,
} from "chrome://global/content/vendor/lit.all.mjs";
import { MozLitElement } from "chrome://global/content/lit-utils.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/smartwindow-chip.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/aitab-image.mjs";

/** @typedef {{ favicon?: string, title?: string, href: string }} SourceLink */
/** @typedef {{ src: string, alt_text?: string }} Image */

/**
 * @property {string} heading - A heading for the text block section
 * @property {Array} paragraphs - Array of one or two paragraphs to be set
 * on the right side of this component
 * @property {SourceLink[]} references - Pages this report was built from.
 * @property {?Image} image - Shown beside the text, which then stacks.
 * @property {"left"|"right"} imagePosition - The side the image is on.
 */
export class AITextBlock extends MozLitElement {
  static properties = {
    heading: { type: String },
    paragraphs: { type: Array },
    references: { type: Array },
    image: { type: Object },
    imagePosition: { type: String, reflect: true, attribute: "image-position" },
  };

  constructor() {
    super();
    this.heading = "";
    this.paragraphs = [];
    this.references = [];
    this.image = null;
    this.imagePosition = "left";
  }

  #renderReferences() {
    if (!this.references.length) {
      return nothing;
    }

    return html` <div class="aitab-text-block-references">
      ${this.references.map(
        chip =>
          html`<smartwindow-chip
            class="aitab-text-block-chip"
            .href=${chip.href}
            .label=${chip.title || chip.href}
            .iconSrc=${chip.favicon ?? ""}
            type="source"
            openLinkEvent="AITab:OpenLink"
          ></smartwindow-chip>`
      )}
    </div>`;
  }

  render() {
    return html`
      <link
        rel="stylesheet"
        href="chrome://browser/content/aiwindow/components/aitab-base.css"
      />
      <link
        rel="stylesheet"
        href="chrome://browser/content/aiwindow/components/aitab-text-block.css"
      />
      <section
        class=${classMap({
          "aitab-text-block": true,
          "aitab-text-block-illustrated": !!this.image?.src,
        })}
      >
        ${this.image?.src
          ? html`<aitab-image
              class="aitab-text-block-image"
              .src=${this.image.src}
              .alt=${this.image.alt_text ?? ""}
            ></aitab-image>`
          : nothing}
        <div class="aitab-text-block-text">
          ${this.heading
            ? html`<h2 class="aitab-text-block-heading aitab-heading-3">
                ${this.heading}
              </h2>`
            : nothing}
          <div class="aitab-text-block-content">
            ${this.paragraphs.map(
              p => html`<p class="aitab-text-block-p">${p}</p>`
            )}
            ${this.#renderReferences()}
          </div>
        </div>
      </section>
    `;
  }
}

customElements.define("aitab-text-block", AITextBlock);
