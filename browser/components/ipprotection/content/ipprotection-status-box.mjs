/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { MozLitElement } from "chrome://global/content/lit-utils.mjs";
import { classMap, html } from "chrome://global/content/vendor/lit.all.mjs";

/**
 * Custom element that implements the state UI for the status card.
 */
export default class IPProtectionStatusBox extends MozLitElement {
  static queries = {
    titleEl: "#title",
    descriptionEl: "#description",
    siteRuleEl: "#site-rule-status-container",
  };

  static shadowRootOptions = {
    ...MozLitElement.shadowRootOptions,
    delegatesFocus: true,
  };

  static properties = {
    headerL10nId: { type: String },
    descriptionL10nId: { type: String },
    descriptionL10nArgs: { type: String },
    descriptionSupportSlug: { type: String },
    type: { type: String },
    siteRuleType: { type: String },
  };

  constructor() {
    super();

    this.keyListener = this.#keyListener.bind(this);
  }

  connectedCallback() {
    super.connectedCallback();
    this.addEventListener("keydown", this.keyListener, { capture: true });
  }

  disconnectedCallback() {
    super.disconnectedCallback();

    this.removeEventListener("keydown", this.keyListener, { capture: true });
  }

  focus() {
    this.connectionButtonEl?.focus();
  }

  handleSupportLinkClick(event) {
    if (!event.target.closest('a[is="moz-support-link"]')) {
      return;
    }
    this.dispatchEvent(
      new CustomEvent("IPProtection:Close", { bubbles: true, composed: true })
    );
  }

  #keyListener(event) {
    let keyCode = event.code;
    switch (keyCode) {
      case "ArrowUp":
      // Intentional fall-through
      case "ArrowDown": {
        event.stopPropagation();
        event.preventDefault();

        let direction =
          keyCode == "ArrowDown"
            ? Services.focus.MOVEFOCUS_FORWARD
            : Services.focus.MOVEFOCUS_BACKWARD;
        Services.focus.moveFocus(
          window,
          null,
          direction,
          Services.focus.FLAG_BYKEY
        );
        break;
      }
    }
  }

  siteRuleTemplate() {
    let descriptionL10nId;
    let iconSrc;
    if (this.siteRuleType == "inclusion") {
      descriptionL10nId = "site-rules-description-inclusion";
      iconSrc =
        "chrome://browser/content/ipprotection/assets/states/ipprotection-on.svg";
    } else if (this.siteRuleType == "exclusion") {
      descriptionL10nId = "site-rules-description-exclusion";
    } else {
      return null;
    }

    return html`<div id="site-rule-status-container" class=${this.siteRuleType}>
      <div id="site-rule-status-text-container">
        <span
          id="site-rule-description"
          data-l10n-id=${descriptionL10nId}
        ></span>
        <span
          id="site-rule-heading"
          data-l10n-id="site-rules-status-heading"
          class="text-deemphasized"
        ></span>
      </div>
      ${iconSrc
        ? html`<img src=${iconSrc} role="presentation" class="icon" />`
        : null}
    </div>`;
  }

  render() {
    let siteRule = this.siteRuleTemplate();
    return html`
      <link
        rel="stylesheet"
        href="chrome://browser/content/ipprotection/ipprotection-status-box.css"
      />
      <div
        id="content-container"
        class=${classMap({
          [this.type]: !!this.type,
          "has-site-rule": !!siteRule,
        })}
      >
        <div class="status-announcement" aria-live="polite" aria-atomic="true">
          ${siteRule}
          <div id="header">
            <div>
              <h1
                id="title"
                data-l10n-id=${this.headerL10nId}
                data-l10n-attrs="aria-label"
              ></h1>
              <div id="content">
                ${this.descriptionL10nId
                  ? html`<span
                      id="description"
                      data-l10n-id=${this.descriptionL10nId}
                      data-l10n-args=${this.descriptionL10nArgs}
                      @click=${this.handleSupportLinkClick}
                    >
                      ${this.descriptionSupportSlug
                        ? html` <a
                            is="moz-support-link"
                            data-l10n-name="learn-more-link"
                            part="support-link"
                            support-page=${this.descriptionSupportSlug}
                          ></a>`
                        : null}
                    </span>`
                  : null}
              </div>
            </div>
            <div>
              <slot name="image"></slot>
            </div>
          </div>
        </div>
        <div id="status-content">
          <slot name="action"></slot>
          <slot name="location-action"></slot>
          <slot name="content"></slot>
        </div>
      </div>
    `;
  }
}

customElements.define("ipprotection-status-box", IPProtectionStatusBox);
