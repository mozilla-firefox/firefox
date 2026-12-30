/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

import { html, styleMap } from "chrome://global/content/vendor/lit.all.mjs";
import { MozLitElement } from "chrome://global/content/lit-utils.mjs";
import {
  LINKS,
  BANDWIDTH,
} from "chrome://browser/content/ipprotection/ipprotection-constants.mjs";
import { formatRemainingBandwidth } from "chrome://browser/content/ipprotection/ipprotection-utils.mjs";

/**
 * Element used for displaying VPN bandwidth usage.
 * By default, the element will display a progress bar and numeric text of the
 * available bandwidth. Adding the attribute `numeric` will only display the
 * numeric text of available bandwidth.
 */
export default class BandwidthUsageCustomElement extends MozLitElement {
  static properties = {
    numeric: { type: Boolean, reflect: true },
    remaining: { type: BigInt }, // Remaining bytes available
    max: { type: BigInt }, // Maximum bytes allowed
    heading: { type: String, fluent: true },
    message: { type: String, fluent: true },
  };

  static queries = {
    description: "#progress-description, #promo-button-heading",
  };

  get bandwidthPercent() {
    const percent = (100 * this.bandwidthUsed) / this.max;
    if (percent >= 90) {
      return 90;
    } else if (percent >= 75) {
      return 75;
    }
    return Math.floor(percent);
  }

  get remainingPercent() {
    return Math.round((100 * Number(this.remaining)) / Number(this.max));
  }

  get remainingMB() {
    return this.remaining / BANDWIDTH.BYTES_IN_MB;
  }

  get remainingGB() {
    return this.remaining / BANDWIDTH.BYTES_IN_GB;
  }

  get maxGB() {
    return this.max / BANDWIDTH.BYTES_IN_GB;
  }

  get bandwidthUsed() {
    return this.max - this.remaining;
  }

  get bandwidthUsedGB() {
    return (this.max - this.remaining) / BANDWIDTH.BYTES_IN_GB;
  }

  get showWarning() {
    return (
      this.remaining > 0 &&
      this.remaining / this.max <= BANDWIDTH.SECOND_THRESHOLD
    );
  }

  get remainingRounded() {
    return formatRemainingBandwidth(this.remaining).value;
  }

  get bandwidthLeftDataL10nId() {
    return formatRemainingBandwidth(this.remaining).useGB
      ? "ip-protection-bandwidth-left-gb-1"
      : "ip-protection-bandwidth-left-mb-1";
  }

  get showPromoButton() {
    return this.numeric && this.remaining > 0;
  }

  get promoDataL10nId() {
    return formatRemainingBandwidth(this.remaining).useGB
      ? "ipprotection-panel-bandwidth-usage"
      : "ipprotection-panel-bandwidth-usage-mb";
  }

  constructor() {
    super();
    this.numeric = false;
  }

  willUpdate() {
    if (this.showPromoButton) {
      this.ownerDocument.l10n.setAttributes(this, this.promoDataL10nId, {
        usageLeft: this.remainingRounded,
        maxUsage: this.maxGB,
      });
    } else if (this.hasAttribute("data-l10n-id")) {
      this.removeAttribute("data-l10n-id");
      this.removeAttribute("data-l10n-args");
    }
  }

  handlePromoClick(event) {
    event.target.documentGlobal.openWebLinkIn(
      LINKS.BANDWIDTH_USAGE_PROMO_URL,
      "tab"
    );
    this.dispatchEvent(
      new CustomEvent("IPProtection:Close", { bubbles: true, composed: true })
    );
  }

  progressBarTemplate() {
    if (this.numeric) {
      return null;
    }

    let descriptionText;
    if (this.remaining > 0) {
      descriptionText = html`<div
        id="progress-description"
        data-l10n-id=${this.bandwidthLeftDataL10nId}
        data-l10n-args=${JSON.stringify({
          usageLeft: this.remainingRounded,
          maxUsage: this.maxGB,
        })}
      >
        <span data-l10n-name="usage"></span>
      </div>`;
    } else {
      descriptionText = html`<span
        id="progress-description"
        data-l10n-id="ip-protection-bandwidth-hit-for-the-month"
        data-l10n-args=${JSON.stringify({
          maxUsage: this.maxGB,
        })}
      ></span>`;
    }

    return html`
      <div class="container">
        <span
          id="bandwidth-section-label"
          data-l10n-id="ip-protection-bandwidth-header-1"
        ></span>
        <div>
          <span
            id="usage-help-text"
            data-l10n-id="ip-protection-bandwidth-help-text"
            data-l10n-args=${JSON.stringify({
              maxUsage: this.maxGB,
            })}
          ></span>
          <a
            is="moz-support-link"
            part="support-link"
            support-page=${LINKS.SUPPORT_SLUG}
          ></a>
        </div>
        <div id="progress-container">
          <progress
            id="progress-bar"
            max=${this.maxGB}
            value=${parseFloat(this.bandwidthUsedGB.toFixed(1))}
            percent=${this.bandwidthPercent}
            aria-labelledby="bandwidth-section-label"
            aria-describedby="progress-description"
          ></progress>
          <div id="min-progress"></div>
        </div>

        ${descriptionText}
      </div>
    `;
  }

  progressIconTemplate() {
    return html`<div id="bandwidth-progress-icon" role="presentation">
      <div
        id="bandwidth-progress-inner"
        style=${styleMap({
          "--bandwidth-remaining-pcent": `${this.remainingPercent}%`,
        })}
      ></div>
    </div>`;
  }

  numericTemplate() {
    if (!this.numeric) {
      return null;
    }

    if (this.showPromoButton) {
      const warningIcon = this.showWarning
        ? html`<img
            id="bandwidth-warning-icon"
            src="chrome://global/skin/icons/warning.svg"
            data-l10n-id="ipprotection-panel-bandwidth-warning-icon"
          />`
        : null;

      return html`<moz-button
        id="bandwidth-promo-button"
        type="ghost"
        @click=${this.handlePromoClick}
      >
        <div class="promo-button-content">
          ${warningIcon ?? this.progressIconTemplate()}
          <div class="promo-button-text">
            <span id="promo-button-heading">${this.heading}</span>
            <span id="promo-button-message">${this.message}</span>
          </div>
        </div>
      </moz-button>`;
    }

    return html`<span
      id="progress-description"
      data-l10n-id="ip-protection-bandwidth-hit-for-the-month"
      data-l10n-args=${JSON.stringify({
        maxUsage: this.maxGB,
      })}
    ></span>`;
  }

  render() {
    let content = null;
    if (this.numeric) {
      content = this.numericTemplate();
    } else {
      content = this.progressBarTemplate();
    }

    return html`<link
        rel="stylesheet"
        href="chrome://browser/content/ipprotection/bandwidth-usage.css"
      />
      ${content}`;
  }
}
customElements.define("bandwidth-usage", BandwidthUsageCustomElement);
