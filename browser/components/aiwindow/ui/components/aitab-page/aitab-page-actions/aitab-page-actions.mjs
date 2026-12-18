/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { html, nothing } from "chrome://global/content/vendor/lit.all.mjs";
import { MozLitElement } from "chrome://global/content/lit-utils.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://global/content/elements/moz-button.mjs";

const REFRESH_EVENT = "aitab-page-actions:refresh";
const DELETE_EVENT = "aitab-page-actions:delete";

/**
 * Page-level controls for a generated AI Tab page: re-fetch the sources the
 * page was built from, or delete the page.
 *
 * Performs neither action itself; it reports intent and the host decides what
 * to do, including asking the user to confirm a delete.
 *
 * Fires `aitab-page-actions:refresh` and `aitab-page-actions:delete`. Both
 * bubble and cross shadow boundaries. A delete's `detail.byKeyboard` says
 * whether the button was pressed from the keyboard.
 *
 * @property {boolean} refreshing - Whether a refresh is in flight. While set,
 *   the refresh button is disabled and reports its progress.
 * @property {boolean} editable - Whether the page can be revised. Refreshing
 *   writes a new version of the page, so it is only offered when it can be.
 */
export class AITabPageActions extends MozLitElement {
  static properties = {
    refreshing: { type: Boolean, reflect: true },
    editable: { type: Boolean },
  };

  constructor() {
    super();
    this.refreshing = false;
    this.editable = true;
  }

  #emit(type, detail) {
    this.dispatchEvent(
      new CustomEvent(type, { bubbles: true, composed: true, detail })
    );
  }

  #onRefresh() {
    if (this.refreshing) {
      return;
    }
    this.#emit(REFRESH_EVENT);
  }

  #renderRefreshButton() {
    if (!this.editable) {
      return nothing;
    }

    return html`
      <moz-button
        class="aitab-action-refresh"
        size="default"
        iconSrc="chrome://global/skin/icons/reload.svg"
        ?disabled=${this.refreshing}
        data-l10n-id=${this.refreshing
          ? "aitab-page-refreshing-sources"
          : "aitab-page-refresh-sources"}
        @click=${() => this.#onRefresh()}
      ></moz-button>
    `;
  }

  render() {
    return html`
      <link
        rel="stylesheet"
        href="chrome://browser/content/aiwindow/components/aitab-page-actions.css"
      />
      <div class="aitab-page-actions">
        ${this.#renderRefreshButton()}
        <moz-button
          class="aitab-action-delete"
          type="icon"
          size="default"
          iconSrc="chrome://global/skin/icons/delete.svg"
          data-l10n-id="aitab-page-delete"
          @click=${event =>
            this.#emit(DELETE_EVENT, { byKeyboard: !event.detail })}
        ></moz-button>
      </div>
    `;
  }
}

customElements.define("aitab-page-actions", AITabPageActions);
