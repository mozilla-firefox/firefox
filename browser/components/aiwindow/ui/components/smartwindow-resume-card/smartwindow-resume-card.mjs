/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { html, nothing } from "chrome://global/content/vendor/lit.all.mjs";
import { MozLitElement } from "chrome://global/content/lit-utils.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://global/content/elements/moz-button.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://global/content/elements/panel-list.mjs";

const MAX_VISIBLE_FAVICONS = 3;

const MENU_ID = "resume-card-menu";

/**
 * A card for resuming a browsing or chat journey.
 *
 * @property {{headline: string, status: string, previewTabs: Array<{url: string, title: string}>}} content - The journey's title, description, and preview tabs
 * @property {string} journeyId - Opaque journey ID included in card events
 */
export class SmartwindowResumeCard extends MozLitElement {
  static properties = {
    content: { type: Object },
    journeyId: { type: String },
  };

  constructor() {
    super();
    this.content = null;
    this.journeyId = null;
  }

  #dispatch(type, detail) {
    this.dispatchEvent(
      new CustomEvent(`smartwindow-resume-card:${type}`, {
        detail,
        bubbles: true,
        composed: true,
      })
    );
  }

  #wasMenuOpenOnPointerDown = false;

  // Capture the menu state before panel-list closes it on mousedown.
  #onCardPointerDown = () => {
    this.#wasMenuOpenOnPointerDown =
      this.shadowRoot.getElementById(MENU_ID)?.open ?? false;
  };

  #onCardClick = event => {
    // Keyboard-generated clicks have detail 0.
    const isPointerClick = event.detail > 0;
    const wasMenuOpen = this.#wasMenuOpenOnPointerDown;
    this.#wasMenuOpenOnPointerDown = false;
    if (isPointerClick && wasMenuOpen) {
      return;
    }

    const selection = this.ownerDocument.getSelection();
    if (isPointerClick && selection && !selection.isCollapsed) {
      return;
    }

    this.#dispatch("resume", {
      journeyId: this.journeyId,
    });
  };

  #onDismissClick = () => {
    this.#dispatch("dismiss", { journeyId: this.journeyId });
  };

  #stopPropagation = e => {
    e.stopPropagation();
  };

  #onMenuItemClick(itemId) {
    this.#dispatch("menu-item-selected", {
      journeyId: this.journeyId,
      itemId,
    });
  }

  #renderFavicons() {
    const tabs = this.content?.previewTabs ?? [];
    if (!tabs.length) {
      return nothing;
    }

    return html`
      <span class="resume-card-favicons">
        ${tabs.slice(0, MAX_VISIBLE_FAVICONS).map(
          tab => html`
            <img
              class="resume-card-favicon"
              src="page-icon:${tab.url}"
              alt=""
              @error=${e => {
                e.target.src = "chrome://global/skin/icons/defaultFavicon.svg";
              }}
            />
          `
        )}
      </span>
    `;
  }

  render() {
    if (!this.content) {
      return html``;
    }

    const tabCount = this.content.previewTabs?.length ?? 0;
    const l10nArgs = JSON.stringify({ text: this.content.headline });

    return html`
      <link
        rel="stylesheet"
        href="chrome://browser/content/aiwindow/components/smartwindow-resume-card.css"
      />
      <div
        class="resume-card"
        @pointerdown=${this.#onCardPointerDown}
        @click=${this.#onCardClick}
      >
        <div class="resume-card-header">
          ${this.#renderFavicons()}
          <span
            class="resume-card-tab-count"
            data-l10n-id="aiwindow-resume-card-tab-count"
            data-l10n-args=${JSON.stringify({ count: tabCount })}
          ></span>
        </div>
        <button class="resume-card-title">
          <span class="resume-card-title-text">${this.content.headline}</span>
        </button>
        <moz-button
          class="resume-card-menu-button"
          type="ghost"
          size="small"
          .menuId=${MENU_ID}
          iconsrc="chrome://global/skin/icons/more.svg"
          data-l10n-id="aiwindow-resume-card-menu"
          data-l10n-args=${l10nArgs}
          @click=${this.#stopPropagation}
        ></moz-button>
        <panel-list id=${MENU_ID} @click=${this.#stopPropagation}>
          <panel-item
            @click=${() => this.#onMenuItemClick("open_tabs")}
            data-l10n-id="aiwindow-resume-card-open-tabs"
          ></panel-item>
          <panel-item
            @click=${() => this.#onMenuItemClick("snooze")}
            data-l10n-id="aiwindow-resume-card-snooze"
          ></panel-item>
          <hr />
          <panel-item
            @click=${this.#onDismissClick}
            data-l10n-id="aiwindow-resume-card-dismiss-menu"
          ></panel-item>
        </panel-list>
        <div class="resume-card-description">${this.content.status}</div>
      </div>
    `;
  }
}

customElements.define("smartwindow-resume-card", SmartwindowResumeCard);
