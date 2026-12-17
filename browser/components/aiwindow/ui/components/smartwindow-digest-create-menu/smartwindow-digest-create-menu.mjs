/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { html, nothing } from "chrome://global/content/vendor/lit.all.mjs";
import { MozLitElement } from "chrome://global/content/lit-utils.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://global/content/elements/moz-button.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/smartwindow-panel-list.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/smartwindow-digest-modal.mjs";

const { XPCOMUtils } = ChromeUtils.importESModule(
  "resource://gre/modules/XPCOMUtils.sys.mjs"
);

const lazy = XPCOMUtils.declareLazy({
  DigestActivity:
    "moz-src:///browser/components/aiwindow/ui/modules/DigestActivity.sys.mjs",
});

/**
 * The "Create a digest" button in the starter prompts row, rendered inside
 * smartwindow-prompts. It opens a menu of suggested digests, and choosing one
 * opens the digest form to create it. The suggestions are reloaded each time
 * the menu opens, and the button hides once there are none.
 *
 * @property {object[]} suggestions - Suggested digests, from DigestManager.
 */
export class SmartWindowDigestCreateMenu extends MozLitElement {
  static properties = {
    suggestions: { type: Array },
    open: { type: Boolean, state: true },
  };

  #groups = [];
  #openOnMouseDown = false;
  #headerTemplate = null;
  #footerTemplate = null;

  constructor() {
    super();
    this.suggestions = [];
    this.open = false;
    this.#headerTemplate = html`<span
      data-l10n-id="smartwindow-digest-create-menu-header"
      @click=${this.#onHeaderClick}
    >
      <a
        href="about:preferences#manageMemories"
        data-l10n-name="memories-link"
        target="_blank"
      ></a>
    </span>`;
    this.#footerTemplate = html`<span
      role="note"
      data-l10n-id="smartwindow-digest-create-menu-coming-soon"
    ></span>`;
  }

  // Render into smartwindow-prompts' shadow root so the button shares the
  // prompt styles.
  createRenderRoot() {
    return this;
  }

  connectedCallback() {
    super.connectedCallback();
    if (lazy.DigestActivity) {
      Services.obs.addObserver(
        this.#onDigestEnabled,
        lazy.DigestActivity.DIGEST_ENABLED
      );
      window.addEventListener("unload", () => this.remove(), { once: true });
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    if (lazy.DigestActivity) {
      Services.obs.removeObserver(
        this.#onDigestEnabled,
        lazy.DigestActivity.DIGEST_ENABLED
      );
    }
  }

  #onDigestEnabled = () => {
    this.#reloadSuggestions();
  };

  willUpdate(changedProperties) {
    if (changedProperties.has("suggestions")) {
      this.hidden = !this.suggestions.length;
      if (this.hidden) {
        this.open = false;
      }
      this.#groups = [
        {
          items: this.suggestions.map(({ id, title }) => ({
            id,
            label: title,
          })),
        },
      ];
    }
  }

  updated() {
    if (this.#menu) {
      this.#menu.anchor = this.#button;
    }
  }

  get #button() {
    return this.querySelector(".sw-digest-create-menu-trigger");
  }

  get #menu() {
    return this.querySelector("smartwindow-panel-list");
  }

  async #reloadSuggestions() {
    if (!lazy.DigestActivity) {
      return;
    }
    try {
      this.suggestions = await lazy.DigestActivity.getCreateMenuSuggestions();
      await this.updateComplete;
    } catch (error) {
      console.error("Failed to load digest suggestions:", error);
    }
  }

  #onMouseDown() {
    this.#openOnMouseDown = this.open;
  }

  async #onClick(event) {
    const wasOpen = this.open || this.#openOnMouseDown;
    this.#openOnMouseDown = false;
    if (wasOpen) {
      this.#menu.hide();
      return;
    }
    await this.#reloadSuggestions();
    if (this.suggestions.length) {
      this.#menu.show(event);
    }
  }

  #onItemSelected(event) {
    event.stopPropagation();
    this.#menu.hide();
    const digest = this.suggestions.find(({ id }) => id === event.detail.id);
    if (digest) {
      this.#openModal(digest);
    }
  }

  #onHeaderClick = event => {
    if (!event.target.closest("a")) {
      return;
    }
    event.preventDefault();
    this.#menu.hide();
    window.browsingContext?.topChromeWindow?.openPreferences("manageMemories");
  };

  #openModal(digest) {
    const doc = this.ownerDocument;
    let modal = doc.body.querySelector(":scope > smartwindow-digest-modal");
    if (!modal) {
      modal = doc.createElement("smartwindow-digest-modal");
      doc.body.append(modal);
    }
    modal.open({ digest });
  }

  render() {
    if (!this.suggestions.length) {
      return nothing;
    }
    return html`
      <moz-button
        class="sw-prompt-button sw-digest-create-menu-trigger"
        iconsrc=${this.open
          ? "chrome://global/skin/icons/arrow-up.svg"
          : "chrome://global/skin/icons/arrow-down.svg"}
        iconposition="end"
        aria-haspopup="menu"
        data-l10n-id="smartwindow-digest-create-menu-trigger"
        @mousedown=${this.#onMouseDown}
        @click=${this.#onClick}
      ></moz-button>
      <smartwindow-panel-list
        .groups=${this.#groups}
        .headerTemplate=${this.#headerTemplate}
        .footerTemplate=${this.#footerTemplate}
        @item-selected=${this.#onItemSelected}
        @shown=${() => (this.open = true)}
        @hidden=${() => (this.open = false)}
      ></smartwindow-panel-list>
    `;
  }
}

customElements.define(
  "smartwindow-digest-create-menu",
  SmartWindowDigestCreateMenu
);
