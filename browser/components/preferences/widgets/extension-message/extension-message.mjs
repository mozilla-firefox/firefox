/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import {
  createRef,
  html,
  ref,
} from "chrome://global/content/vendor/lit.all.mjs";
import { MozLitElement } from "chrome://global/content/lit-utils.mjs";

/** @import { LitElement, Ref } from "chrome://global/content/vendor/lit.all.mjs" */
/** @import { SettingControllingExtensionInfo } from "chrome://global/content/preferences/Setting.mjs" */

export class ExtensionMessage extends MozLitElement {
  static properties = {
    extensionInfo: { type: Object },
    disableControllingExtension: { type: Function, attribute: false },
    showEnableExtensionMessage: { type: Boolean, state: true },
    isDisablingExtension: { type: Boolean, state: true },
  };

  static queries = {
    controlledMessageBar: ".extension-controlled-message-bar",
    reenableMessageBar: ".reenable-extensions-message-bar",
  };

  constructor() {
    super();

    /**
     * @type {SettingControllingExtensionInfo | undefined}
     */
    this.extensionInfo = undefined;

    /**
     * Must already be bound to its owner, it is called without a receiver.
     *
     * @type {(() => Promise<void>) | undefined}
     */
    this.disableControllingExtension = undefined;

    /** @type {Ref<LitElement>} */
    this.controlledMessageBarRef = createRef();

    /** @type {Ref<LitElement>} */
    this.enableMessageBarRef = createRef();

    /**
     * @type {boolean}
     */
    this.showEnableExtensionMessage = false;

    /**
     * @type {boolean}
     */
    this.isDisablingExtension = false;
  }

  get extensionName() {
    return this.extensionInfo?.name;
  }

  get extensionMessageId() {
    return this.extensionInfo?.l10nId;
  }

  get extensionSupportPage() {
    return this.extensionInfo?.supportPage;
  }

  async disableExtension() {
    this.isDisablingExtension = true;
    this.showEnableExtensionMessage = true;
    await this.disableControllingExtension?.();
    this.isDisablingExtension = false;
  }

  isControlledByExtension() {
    return this.extensionInfo?.id && this.extensionInfo?.name;
  }

  handleEnableExtensionDismiss() {
    this.showEnableExtensionMessage = false;
  }

  /**
   * @param {MouseEvent} event
   */
  navigateToAddons(event) {
    let link = /** @type {HTMLAnchorElement} */ (event.target);
    if (link.matches("a[data-l10n-name='addons-link']")) {
      event.preventDefault();
      // @ts-ignore
      let mainWindow = window.browsingContext.topChromeWindow;
      mainWindow.BrowserAddonUI.openAddonsMgr("addons://list/extension");
    }
  }

  render() {
    let messageBar;

    // NOTE: the showEnableMessage message bar should ONLY appear when
    // there are no extensions controlling the setting.
    if (this.isControlledByExtension()) {
      let supportPage = this.extensionSupportPage;
      messageBar = html`<moz-message-bar
        class="extension-controlled-message-bar"
        ${ref(this.controlledMessageBarRef)}
        .messageL10nId=${this.extensionMessageId ??
        "extension-controlling-feature"}
        .messageL10nArgs=${{ name: this.extensionName }}
      >
        ${supportPage
          ? html`<a
              is="moz-support-link"
              slot="support-link"
              support-page=${supportPage}
            ></a>`
          : ""}
        ${this.extensionInfo?.mayDisable
          ? html`<moz-button
              slot="actions"
              @click=${this.disableExtension}
              ?disabled=${this.isDisablingExtension}
              data-l10n-id="disable-extension"
            ></moz-button>`
          : ""}
      </moz-message-bar>`;
    } else if (this.showEnableExtensionMessage) {
      messageBar = html`<moz-message-bar
        class="reenable-extensions-message-bar"
        dismissable=""
        ${ref(this.enableMessageBarRef)}
        @message-bar:user-dismissed=${this.handleEnableExtensionDismiss}
      >
        <span
          @click=${this.navigateToAddons}
          slot="message"
          data-l10n-id="extension-controlled-enable-2"
        >
          <a data-l10n-name="addons-link" href="#"></a>
        </span>
      </moz-message-bar>`;
    }

    return messageBar
      ? html`<link
            rel="stylesheet"
            href="chrome://browser/content/preferences/widgets/extension-message.css"
          />${messageBar}`
      : "";
  }
}
customElements.define("extension-message", ExtensionMessage);
