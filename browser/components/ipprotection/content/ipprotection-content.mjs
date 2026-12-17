/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

import { MozLitElement } from "chrome://global/content/lit-utils.mjs";
import { html, ifDefined } from "chrome://global/content/vendor/lit.all.mjs";
import {
  ADDITIONAL_LOCATIONS_AVAILABLE,
  BANDWIDTH,
  LINKS,
} from "chrome://browser/content/ipprotection/ipprotection-constants.mjs";
import {
  countryName,
  formatRemainingBandwidth,
} from "chrome://browser/content/ipprotection/ipprotection-utils.mjs";

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  IPProtectionServerlist:
    "moz-src:///toolkit/components/ipprotection/IPProtectionServerlist.sys.mjs",
});

const { ERRORS } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/ipprotection/IPPProxyManager.sys.mjs"
);

// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/ipprotection/ipprotection-message-bar.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/ipprotection/ipprotection-unauthenticated.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/ipprotection/ipprotection-status-card.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/ipprotection/ipprotection-status-box.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://browser/content/ipprotection/bandwidth-usage.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://global/content/elements/moz-toggle.mjs";
// eslint-disable-next-line import-x/no-unassigned-import
import "chrome://global/content/elements/moz-promo.mjs";

const SITE_RULES_SETTINGS_PANE = "privacy-vpnsiterules";
const PROMO_END_DATE = new Date(2027, 0, 31);

/**
 * Custom element that implements a message bar and status card for IP protection.
 */
export default class IPProtectionContentElement extends MozLitElement {
  static queries = {
    unauthenticatedEl: "ipprotection-unauthenticated",
    messagebarEl: "ipprotection-message-bar",
    statusCardEl: "ipprotection-status-card",
    locationButtonEl: "#vpn-location-button",
    bandwidthUsageEl: "bandwidth-usage",
    upgradeEl: "#upgrade-vpn-content",
    activeSubscriptionEl: "#active-subscription-vpn-content",
    supportLinkEl: "#vpn-support-link",
    statusBoxEl: "ipprotection-status-box",
    tryAgainButtonEl: "#try-again-button",
    continueWithoutVpnButtonEl: "#continue-without-vpn-button",
    siteExclusionControlEl: "#site-exclusion-control",
    siteExclusionToggleEl: "#site-exclusion-toggle",
    siteExclusionDescriptionEl: '#site-exclusion-toggle > [slot="description"]',
    siteRulesEl: "#site-rules-control",
    siteInclusionPromptEl: "#site-inclusion-prompt",
    autoStartPromptEl: "#auto-start-prompt",
    autoStartPromptButtonEl: "#auto-start-prompt-button",
    settingsButtonEl: "#vpn-settings-button",
  };

  static properties = {
    state: { type: Object, attribute: false },
    _messageDismissed: { type: Boolean, state: true },
  };

  #prevBandwidthWarning = false;

  constructor() {
    super();

    this.state = {};

    this.messageBarListener = this.#messageBarListener.bind(this);
    this.statusCardListener = this.#statusCardListener.bind(this);
    this._messageDismissed = false;
  }

  connectedCallback() {
    super.connectedCallback();
    this.dispatchEvent(new CustomEvent("IPProtection:Init", { bubbles: true }));
    this.addEventListener(
      "ipprotection-status-card:user-toggled-on",
      this.#statusCardListener
    );
    this.addEventListener(
      "ipprotection-status-card:user-toggled-off",
      this.#statusCardListener
    );
    this.addEventListener(
      "ipprotection-message-bar:user-dismissed",
      this.#messageBarListener
    );
  }

  disconnectedCallback() {
    super.disconnectedCallback();

    this.removeEventListener(
      "ipprotection-status-card:user-toggled-on",
      this.#statusCardListener
    );
    this.removeEventListener(
      "ipprotection-status-card:user-toggled-off",
      this.#statusCardListener
    );
    this.removeEventListener(
      "ipprotection-message-bar:user-dismissed",
      this.#messageBarListener
    );
  }

  get canEnableConnection() {
    return this.state && this.state.isProtectionEnabled && !this.state.error;
  }

  get hasSiteExclusion() {
    return this.state?.siteData?.isExclusion ?? false;
  }

  get hasSiteInclusion() {
    return this.state?.siteData?.isInclusion ?? false;
  }

  get hasSiteRule() {
    return this.state?.siteData?.hasSiteRule ?? false;
  }

  get #hasErrors() {
    return !this.state || !!this.state.error;
  }

  handleClickSupportLink(event) {
    const win = event.target.documentGlobal;

    if (event.target === this.supportLinkEl) {
      event.preventDefault();
      win.openWebLinkIn(LINKS.PRODUCT_URL, "tab");
      this.dispatchEvent(
        new CustomEvent("IPProtection:Close", { bubbles: true })
      );
    }
  }

  handleUpgrade(event) {
    const win = event.target.documentGlobal;
    win.openWebLinkIn(LINKS.PRODUCT_URL + "#pricing", "tab");
    // Close the panel
    this.dispatchEvent(
      new CustomEvent("IPProtection:ClickUpgrade", { bubbles: true })
    );

    Glean.ipprotection.clickUpgradeButton.record();
  }

  handleTryAgain() {
    this.dispatchEvent(
      new CustomEvent("IPProtection:UserRetry", { bubbles: true })
    );
  }

  handleToggleOff() {
    this.dispatchEvent(
      new CustomEvent("IPProtection:UserDisable", { bubbles: true })
    );
  }

  focus() {
    if (this.state.unauthenticated) {
      this.unauthenticatedEl?.focus();
    } else {
      this.statusCardEl?.focus();
    }
  }

  #statusCardListener(event) {
    if (event.type === "ipprotection-status-card:user-toggled-on") {
      this.dispatchEvent(
        new CustomEvent("IPProtection:UserEnable", { bubbles: true })
      );
    } else if (event.type === "ipprotection-status-card:user-toggled-off") {
      this.handleToggleOff();
    }
  }

  #messageBarListener(event) {
    if (event.type === "ipprotection-message-bar:user-dismissed") {
      this._messageDismissed = true;
      this.state.error = "";

      if (this.state.bandwidthWarning) {
        const threshold = Services.prefs.getIntPref(
          "browser.ipProtection.bandwidthThreshold",
          0
        );
        this.dispatchEvent(
          new CustomEvent("IPProtection:DismissBandwidthWarning", {
            bubbles: true,
            composed: true,
            detail: { threshold },
          })
        );
      }
    }
  }

  handleToggleUseVPN(event) {
    let isEnabled = event.target.pressed;

    if (isEnabled) {
      this.dispatchEvent(
        new CustomEvent("IPProtection:UserEnableVPNForSite", {
          bubbles: true,
        })
      );
    } else {
      this.dispatchEvent(
        new CustomEvent("IPProtection:UserDisableVPNForSite", {
          bubbles: true,
          composed: true,
        })
      );
    }
  }

  handleClickSiteRulesLink(event) {
    event.preventDefault();
    const win = event.target.documentGlobal;
    Glean.ipprotection.rulesPageOpened.record({ entrypoint: "panel" });
    win.openPreferences(SITE_RULES_SETTINGS_PANE);
    this.dispatchEvent(
      new CustomEvent("IPProtection:Close", { bubbles: true, composed: true })
    );
  }

  handleDismissSiteInclusionPrompt() {
    this.dispatchEvent(
      new CustomEvent("IPProtection:DismissSiteInclusionPrompt", {
        bubbles: true,
        composed: true,
      })
    );
  }

  handleEnableAutoStart() {
    this.dispatchEvent(
      new CustomEvent("IPProtection:EnableAutoStart", {
        bubbles: true,
        composed: true,
      })
    );
  }

  handleDismissAutoStartPrompt() {
    this.dispatchEvent(
      new CustomEvent("IPProtection:DismissAutoStartPrompt", {
        bubbles: true,
        composed: true,
      })
    );
  }

  handleDismissLocationMessageBar(event) {
    this.dispatchEvent(
      new CustomEvent("IPProtection:DismissLocationMessageBar", {
        bubbles: true,
        composed: true,
      })
    );
    event.stopPropagation();
  }

  handleClickSettingsButton(event) {
    event.preventDefault();
    const win = event.target.documentGlobal;
    win.openPreferences("privacy-vpn");
    this.dispatchEvent(
      new CustomEvent("IPProtection:Close", { bubbles: true, composed: true })
    );
  }

  updated(changedProperties) {
    super.updated(changedProperties);

    // Clear messages when there is an error.
    if (this.state.error) {
      this._messageDismissed = false;
    }

    // Reset dismissed state when a higher bandwidth threshold is crossed.
    if (
      this.state.bandwidthWarning &&
      !this.#prevBandwidthWarning &&
      this._messageDismissed
    ) {
      this._messageDismissed = false;
    }
    this.#prevBandwidthWarning = !!this.state.bandwidthWarning;
  }

  handleLocationButtonClick(e) {
    this.dispatchEvent(
      new CustomEvent("IPProtection:UserShowLocations", {
        bubbles: true,
        composed: true,
        detail: {
          keyboardActivated: e.detail === 0,
          locationButton: this.locationButtonEl,
        },
      })
    );
  }

  locationSelectionButtonTemplate() {
    let locationCode = this.state.location;
    if (
      locationCode &&
      !this.state.isPremium &&
      lazy.IPProtectionServerlist.getLocation(locationCode)?.country.locked
    ) {
      locationCode = "REC";
    }

    const country =
      locationCode && locationCode !== "REC" ? countryName(locationCode) : null;

    return html`
      <moz-button
        id="vpn-location-button"
        class="toolbarbutton"
        ?disabled=${this.state.isActivating}
        closemenu="none"
        @click=${this.handleLocationButtonClick}
      >
        <span class="location-btn-content">
          ${country
            ? html`<span
                data-l10n-id="ipprotection-location-country-button"
                data-l10n-args=${JSON.stringify({ country })}
              ></span>`
            : html`<span
                data-l10n-id="ipprotection-recommended-location-button"
              ></span>`}
          <img
            class="arrow-icon"
            src="chrome://global/skin/icons/arrow-right.svg"
            role="presentation"
          />
        </span>
      </moz-button>
    `;
  }

  messageBarTemplate() {
    let messageId;
    let messageLink;
    let messageLinkl10nId;
    let messageLinkL10nArgs;
    let messageType = "info";

    if (this.state.bandwidthWarning && this.state.bandwidthUsage) {
      messageType = "warning";
      const { value: usageLeft, useGB } = formatRemainingBandwidth(
        this.state.bandwidthUsage.remaining
      );
      const maxUsage = this.state.bandwidthUsage.max / BANDWIDTH.BYTES_IN_GB;

      messageId = useGB
        ? "ipprotection-message-bandwidth-warning"
        : "ipprotection-message-bandwidth-warning-mb";

      messageLinkL10nArgs = JSON.stringify({
        usageLeft,
        maxUsage,
      });
    } else if (this.state.onboardingMessage) {
      messageId = this.state.onboardingMessage;
      messageType = "infoLink";

      switch (this.state.onboardingMessage) {
        case "ipprotection-message-continuous-onboarding-intro":
          break;
        case "ipprotection-message-continuous-onboarding-autostart":
          messageLink = "about:settings#privacy";
          messageLinkl10nId = "setting-link";
          break;
        case "ipprotection-message-continuous-onboarding-site-settings":
          messageLink = "about:settings#privacy";
          messageLinkl10nId = "setting-link";
          break;
      }
    }

    return html`
      <ipprotection-message-bar
        class="vpn-top-content"
        type=${messageType}
        .messageId=${ifDefined(messageId)}
        .messageLink=${ifDefined(messageLink)}
        .messageLinkl10nId=${ifDefined(messageLinkl10nId)}
        .messageLinkL10nArgs=${ifDefined(messageLinkL10nArgs)}
        .bandwidthUsage=${ifDefined(this.state.bandwidthUsage)}
      ></ipprotection-message-bar>
    `;
  }

  additionalLocationMessageBarTemplate() {
    const messageId = "ipprotection-message-default-browser-confirmation";
    return html`
      <ipprotection-message-bar
        class="vpn-top-content"
        type="success"
        .messageId=${messageId}
        .messageLinkL10nArgs=${JSON.stringify({
          additionalLocationsCount: ADDITIONAL_LOCATIONS_AVAILABLE,
        })}
        @ipprotection-message-bar:user-dismissed=${this
          .handleDismissLocationMessageBar}
      ></ipprotection-message-bar>
    `;
  }

  #showTopMessageBar() {
    return (
      (this.state.onboardingMessage || this.state.bandwidthWarning) &&
      !this._messageDismissed &&
      !this.state.unauthenticated &&
      !this.state.paused &&
      !this.state.error
    );
  }

  #showSiteInclusionPrompt() {
    return (
      this.state.isSiteInclusionsEnabled &&
      this.state.showSiteInclusionPrompt &&
      this.state.siteData &&
      !this.hasSiteInclusion &&
      !this.hasSiteExclusion &&
      this.canEnableConnection
    );
  }

  /**
   * @returns {"inclusion"|"exclusion"|null}
   *  The type of site rule currently overriding the global VPN state for this
   *  site, or null if no rule is taking effect.
   */
  get #activeSiteRuleType() {
    if (
      !this.state.isSiteInclusionsEnabled ||
      !this.state.isActive ||
      !this.state.siteData ||
      this.#hasErrors ||
      !this.hasSiteRule
    ) {
      return null;
    }

    // A rule only takes effect when it is the opposite of the global VPN state.
    if (this.hasSiteInclusion && !this.state.isProtectionEnabled) {
      return "inclusion";
    }
    if (this.hasSiteExclusion && this.state.isProtectionEnabled) {
      return "exclusion";
    }
    return null;
  }

  statusCardTemplate() {
    let hasExclusion =
      !this.state.isSiteInclusionsEnabled && this.hasSiteExclusion;

    return html`
      <ipprotection-status-card
        .protectionEnabled=${this.canEnableConnection}
        .hasExclusion=${hasExclusion}
        .siteRuleType=${this.#activeSiteRuleType}
        .isActivating=${this.state.isActivating}
        .hasUpgraded=${this.state.hasUpgraded}
      ></ipprotection-status-card>
    `;
  }

  bandwidthUsageTemplate() {
    if (this.state.bandwidthUsage) {
      return html`<bandwidth-usage
        remaining=${this.state.bandwidthUsage.remaining}
        max=${this.state.bandwidthUsage.max}
        numeric
      ></bandwidth-usage>`;
    }

    if (!this.state.bandwidthUnlimited) {
      return null;
    }

    if (this.state.hasUpgraded) {
      return html`<span
        class="unlimited-bandwidth"
        data-l10n-id="ipprotection-unlimited-bandwidth-upgraded"
      ></span>`;
    }

    return html`<span
      class="unlimited-bandwidth"
      data-l10n-id="ipprotection-unlimited-bandwidth-promo"
      data-l10n-args=${JSON.stringify({
        endDate: PROMO_END_DATE.getTime(),
      })}
    ></span>`;
  }

  upgradeTemplate() {
    if (this.state.hasUpgraded || this.state.upgradeNotAvailable) {
      return null;
    }

    return html` <div slot="content">
      <link
        rel="stylesheet"
        href="chrome://browser/content/ipprotection/ipprotection-content.css"
      />
      <div id="upgrade-vpn-content">
        <h2
          id="upgrade-vpn-title"
          data-l10n-id="upgrade-vpn-title"
          class="vpn-title"
        ></h2>
        <span
          id="upgrade-vpn-description"
          data-l10n-id="upgrade-vpn-description"
          class="vpn-description"
        ></span>
        <moz-button
          id="upgrade-vpn-button"
          class="vpn-button"
          type="primary"
          data-l10n-id="upgrade-vpn-button"
          @click=${this.handleUpgrade}
        ></moz-button>
      </div>
    </div>`;
  }

  errorTemplate() {
    const isNetworkError = this.state.error === ERRORS.NETWORK;
    const isRestrictedGeoError = this.state.error === ERRORS.VPN_UNAVAILABLE;

    let headerL10nId = "ipprotection-connection-status-blocked-error-title-2";
    let descriptionL10nId = null;
    let errorType = ERRORS.GENERIC;
    let imageSrc =
      "chrome://browser/content/ipprotection/assets/states/ipprotection-error.svg";
    let supportSlug = null;
    let showButtons = true;
    const isRetrying = !!this.state.isRetrying;

    if (isNetworkError) {
      headerL10nId = "ipprotection-connection-status-network-error-title-1";
      descriptionL10nId =
        "ipprotection-connection-status-network-error-description";
      errorType = ERRORS.NETWORK;
      showButtons = false;
      imageSrc =
        "chrome://browser/content/ipprotection/assets/states/ipprotection-info.svg";
    } else if (isRestrictedGeoError) {
      headerL10nId = "ipprotection-connection-status-blocked-error-title-2";
      descriptionL10nId =
        "ipprotection-connection-status-blocked-error-description-1";
      errorType = ERRORS.VPN_UNAVAILABLE;
      showButtons = false;
      imageSrc = null;
      supportSlug = LINKS.NO_ACCESS_SUPPORT_SLUG;
    }

    if (isRetrying) {
      headerL10nId = "ipprotection-connection-status-trying-again-title-1";
      descriptionL10nId = null;
    }

    return html`
      <ipprotection-status-box
        .headerL10nId=${headerL10nId}
        .descriptionL10nId=${descriptionL10nId}
        .descriptionSupportSlug=${ifDefined(supportSlug)}
        .type=${errorType}
      >
        ${imageSrc
          ? html`
              <img
                slot="image"
                role="presentation"
                class="icon"
                src=${imageSrc}
              />
            `
          : null}
        ${showButtons
          ? html`
              <moz-button
                id="try-again-button"
                slot="action"
                type="primary"
                data-l10n-id="ipprotection-connection-status-try-again-button"
                ?disabled=${isRetrying}
                @click=${this.handleTryAgain}
                closemenu="none"
              ></moz-button>
            `
          : null}
        ${showButtons && this.state.isDefaultMode
          ? html`
              <moz-button
                id="continue-without-vpn-button"
                slot="action"
                type="secondary"
                class="toolbarbutton"
                data-l10n-id="ipprotection-connection-error-continue-without-vpn-1"
                ?disabled=${isRetrying}
                @click=${this.handleToggleOff}
                closemenu="none"
              ></moz-button>
            `
          : null}
      </ipprotection-status-box>
    `;
  }

  pausedTemplate() {
    return html`
      <ipprotection-status-box
        headerL10nId="ipprotection-connection-status-paused-title-2"
        descriptionL10nId="ipprotection-connection-status-paused-description-1"
        .descriptionL10nArgs=${JSON.stringify({
          maxUsage: this.state.bandwidthUsage.max / BANDWIDTH.BYTES_IN_GB,
        })}
        type="paused"
      >
        <img
          slot="image"
          role="presentation"
          class="icon"
          src="chrome://browser/content/ipprotection/assets/states/ipprotection-paused.svg"
        />
        ${this.upgradeTemplate()}
      </ipprotection-status-box>
    `;
  }

  siteInclusionPromptTemplate() {
    if (!this.#showSiteInclusionPrompt()) {
      return null;
    }

    return html`<moz-promo
      id="site-inclusion-prompt"
      class="vpn-prompt"
      type="vibrant"
      data-l10n-id="site-rules-inclusion-prompt"
      data-l10n-args=${JSON.stringify({
        website: this.state.siteData.host,
      })}
      dismissable
      @promo:user-dismissed=${this.handleDismissSiteInclusionPrompt}
    ></moz-promo>`;
  }

  autoStartPromptTemplate() {
    if (this.state.autoStartPrompt === "success") {
      return html`<moz-promo
        id="auto-start-prompt"
        class="vpn-prompt"
        type="vibrant"
        data-l10n-id="ip-protection-auto-on-promo-success"
        dismissable
        @promo:user-dismissed=${this.handleDismissAutoStartPrompt}
      ></moz-promo>`;
    }

    if (this.state.autoStartPrompt === "promo") {
      return html`<moz-promo
        id="auto-start-prompt"
        class="vpn-prompt"
        type="vibrant"
        data-l10n-id="ip-protection-auto-on-promo"
        dismissable
        @promo:user-dismissed=${this.handleDismissAutoStartPrompt}
      >
        <moz-button
          id="auto-start-prompt-button"
          slot="actions"
          type="secondary"
          size="small"
          data-l10n-id="ip-protection-auto-on-promo-button"
          closemenu="none"
          @click=${this.handleEnableAutoStart}
        ></moz-button>
      </moz-promo>`;
    }

    return null;
  }

  siteRulesSettingsLinkTemplate() {
    if (!this.state.isSiteInclusionsEnabled || !this.state.siteData) {
      return null;
    }

    return html` <moz-button
      id="site-rules-control"
      class="vpn-bottom-item"
      type="ghost"
      data-l10n-id="site-rules-manage-rules-link-text"
      iconsrc="chrome://browser/content/ipprotection/assets/vpn-website-rules-icon.svg"
      @click=${this.handleClickSiteRulesLink}
    >
    </moz-button>`;
  }

  exclusionToggleTemplate() {
    if (
      !this.state.isSiteExceptionsEnabled ||
      this.state.isSiteInclusionsEnabled ||
      !this.state.siteData ||
      !this.state.isProtectionEnabled ||
      this.#hasErrors
    ) {
      return null;
    }

    const hasExclusion = this.hasSiteExclusion;
    const siteExclusionToggleStateL10nId = hasExclusion
      ? "site-exclusion-toggle-disabled-1"
      : "site-exclusion-toggle-enabled-1";
    return html` <div id="site-exclusion-control">
        <moz-toggle
          data-l10n-id=${siteExclusionToggleStateL10nId}
          data-l10n-attrs="label"
          id="site-exclusion-toggle"
          iconsrc="chrome://browser/content/ipprotection/assets/shield-vpn-exceptions.svg"
          inputlayout="inline-end"
          ?pressed=${!hasExclusion}
          @toggle=${this.handleToggleUseVPN}
          >${!hasExclusion
            ? html`<span
                slot="description"
                data-l10n-id="site-exclusion-toggle-description"
              ></span>`
            : null}
        </moz-toggle>
      </div>
      <hr role="separator" />`;
  }

  footerTemplate() {
    return html`
      <moz-button
        type="ghost"
        data-l10n-id="ipprotection-settings-link"
        iconsrc="chrome://global/skin/icons/settings.svg"
        id="vpn-settings-button"
        class="vpn-bottom-item"
        @click=${this.handleClickSettingsButton}
      >
        ></moz-button
      >
    `;
  }

  enrollingTemplate() {
    return html`
      <div id="outer-enrolling-container" aria-busy="true">
        <div id="enrolling-container">
          <div class="skeleton skeleton-title"></div>
          <div class="skeleton skeleton-line-thick"></div>
        </div>
        <div class="skeleton skeleton-line-thick skeleton-line-outer"></div>
        <div class="skeleton skeleton-line"></div>
      </div>
    `;
  }

  mainContentTemplate() {
    if (this.state.isEnrolling) {
      return html`${this.enrollingTemplate()}
      ${this.siteRulesSettingsLinkTemplate()}${this.footerTemplate()}`;
    }

    if (this.state.unauthenticated) {
      return html`
        <ipprotection-unauthenticated></ipprotection-unauthenticated>
      `;
    }

    if (this.#hasErrors) {
      return html` ${this.errorTemplate()}
        <div class="vpn-bottom-content">
          ${this.bandwidthUsageTemplate()}
          ${this.siteRulesSettingsLinkTemplate()} ${this.footerTemplate()}
        </div>`;
    }

    if (this.state.paused) {
      return html` ${this.pausedTemplate()}
        <div class="vpn-bottom-content">${this.footerTemplate()}</div>`;
    }

    const bottomMessageBar = this.state.showAdditionalLocationConfirmation
      ? this.additionalLocationMessageBarTemplate()
      : null;

    const topMessageBar = this.#showTopMessageBar()
      ? this.messageBarTemplate()
      : null;

    if (this.state.isSiteInclusionsEnabled) {
      return html`
        ${topMessageBar} ${this.statusCardTemplate()}
        ${this.locationSelectionButtonTemplate()}
        <div class="vpn-bottom-content">
          ${bottomMessageBar} ${this.autoStartPromptTemplate()}
          ${this.bandwidthUsageTemplate()} ${this.siteInclusionPromptTemplate()}
          ${this.siteRulesSettingsLinkTemplate()} ${this.footerTemplate()}
        </div>
      `;
    }

    return html`
      ${topMessageBar} ${this.statusCardTemplate()}
      ${this.locationSelectionButtonTemplate()} ${bottomMessageBar}
      ${this.autoStartPromptTemplate()} ${this.bandwidthUsageTemplate()}
      ${this.exclusionToggleTemplate()}
      <div class="vpn-bottom-content">${this.footerTemplate()}</div>
    `;
  }

  render() {
    // TODO: Conditionally render post-upgrade subview within #ipprotection-content-wrapper - Bug 1973813
    return html`
      <link
        rel="stylesheet"
        href="chrome://browser/content/ipprotection/ipprotection-content.css"
      />
      <div id="ipprotection-content-wrapper">${this.mainContentTemplate()}</div>
    `;
  }
}

customElements.define("ipprotection-content", IPProtectionContentElement);
