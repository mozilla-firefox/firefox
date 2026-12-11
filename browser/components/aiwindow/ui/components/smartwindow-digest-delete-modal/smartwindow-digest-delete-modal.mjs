/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { html } from "chrome://global/content/vendor/lit.all.mjs";
import { MozLitElement } from "chrome://global/content/lit-utils.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/smartwindow-confirmation-modal.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/smartwindow-confirmation-card.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/aiwindow/components/smartwindow-digest-toast.mjs";

const { XPCOMUtils } = ChromeUtils.importESModule(
  "resource://gre/modules/XPCOMUtils.sys.mjs"
);
const lazy = XPCOMUtils.declareLazy({
  DigestActivity:
    "moz-src:///browser/components/aiwindow/ui/modules/DigestActivity.sys.mjs",
  DigestManager:
    "moz-src:///browser/components/aiwindow/models/memories/digests/DigestManager.sys.mjs",
});

/**
 * Asks the user to confirm deleting a digest.
 * Components call open() with the stored digest.
 * A failed delete shows an error toast.
 * Confirming disables the digest, which also deletes its page,
 * removes its prompt from every window, and reports the outcome with
 * bubbling events:
 * - digest-delete:success, detail: { digest }
 * - digest-delete:error, detail: { error }
 */
export class SmartWindowDigestDeleteModal extends MozLitElement {
  static queries = {
    modal: "smartwindow-confirmation-modal",
  };

  #digest = null;

  /**
   * Opens the modal for a digest.
   *
   * @param {object} options
   * @param {object} options.digest - The stored digest, from DigestManager.
   */
  async open({ digest }) {
    this.#digest = digest;
    await this.updateComplete;
    await this.modal.open();
  }

  close() {
    this.modal?.close();
  }

  #dispatch(eventName, detail) {
    this.dispatchEvent(
      new CustomEvent(`digest-delete:${eventName}`, {
        detail,
        bubbles: true,
        composed: true,
      })
    );
  }

  async #onConfirm() {
    try {
      const disabled = await lazy.DigestManager.disableDigest(this.#digest.id);
      if (!disabled) {
        throw new Error("Digest not found");
      }
      lazy.DigestActivity.dismiss(disabled.id);
      this.#dispatch("success", { digest: disabled });
    } catch (error) {
      console.error("Failed to delete digest:", error);
      this.#showErrorToast();
      this.#dispatch("error", { error });
    }
  }

  #showErrorToast() {
    const toast = this.ownerDocument.createElement("smartwindow-digest-toast");
    Object.assign(toast, { type: "error", mode: "delete" });
    this.ownerDocument.body.append(toast);
  }

  render() {
    return html`
      <smartwindow-confirmation-modal
        label-l10n-id="smartwindow-digest-delete-modal"
        @smartwindow-confirmation-card:confirm=${this.#onConfirm}
      >
        <smartwindow-confirmation-card
          heading-l10n-id="smartwindow-digest-delete-heading"
          message-l10n-id="smartwindow-digest-delete-message"
          confirm-l10n-id="smartwindow-digest-delete-confirm"
        ></smartwindow-confirmation-card>
      </smartwindow-confirmation-modal>
    `;
  }
}

customElements.define(
  "smartwindow-digest-delete-modal",
  SmartWindowDigestDeleteModal
);
