/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

/**
 * @import { AIFeature } from "chrome://global/content/ml/AIFeature.sys.mjs"
 * @typedef {typeof OnDeviceModelFeatures[keyof typeof OnDeviceModelFeatures]} OnDeviceModelFeaturesEnum
 * @typedef {typeof AiControlGlobalStates[keyof typeof AiControlGlobalStates]} AiControlGlobalStatesEnum
 */

const XPCOMUtils = ChromeUtils.importESModule(
  "resource://gre/modules/XPCOMUtils.sys.mjs"
).XPCOMUtils;
const lazy = XPCOMUtils.declareLazy({
  AIWindow:
    "moz-src:///browser/components/aiwindow/ui/modules/AIWindow.sys.mjs",
  GenAI: "moz-src:///browser/components/genai/GenAI.sys.mjs",
  GeneratedWidgetsFeature:
    "moz-src:///browser/components/widgets/GeneratedWidgetsFeature.sys.mjs",
  LinkPreview: "moz-src:///browser/components/genai/LinkPreview.sys.mjs",
  PdfJsGuessAltTextFeature: "resource://pdf.js/PdfJsAIFeature.sys.mjs",
  SmartTabGroupingManager:
    "moz-src:///browser/components/tabbrowser/SmartTabGrouping.sys.mjs",
  SpeechRecognitionFeature:
    "moz-src:///dom/media/webspeech/recognition/SpeechRecognitionFeature.sys.mjs",
  TranslationsFeature:
    "chrome://global/content/translations/TranslationsFeature.sys.mjs",
});

/**
 * Features that support on-device AI models.
 */
const OnDeviceModelFeatures = Object.freeze({
  TabGroups: "smartTabGroups",
  KeyPoints: "linkPreviewKeyPoints",
  PdfAltText: "pdfjsAltText",
  Translations: "translations",
  SidebarChatbot: "sidebarChatbot",
  SmartWindow: "smartWindow",
  SpeechRecognition: "speechRecognition",
  GeneratedWidgets: "generatedWidgets",
});

const AiControlGlobalStates = Object.freeze({
  available: "available",
  blocked: "blocked",
});

/** @type {Record<OnDeviceModelFeaturesEnum, string[]>} */
const FeaturePrefs = Object.freeze({
  [OnDeviceModelFeatures.PdfAltText]: [
    "pdfjs.enableGuessAltText",
    "pdfjs.enableAltTextModelDownload",
    "pdfjs.enableAltText",
  ],
  [OnDeviceModelFeatures.KeyPoints]: [
    "browser.ml.linkPreview.enabled",
    "browser.ml.linkPreview.optin",
  ],
  [OnDeviceModelFeatures.TabGroups]: [
    "browser.tabs.groups.enabled",
    "browser.tabs.groups.smart.enabled",
    "browser.tabs.groups.smart.userEnabled",
    "browser.tabs.groups.smart.optin",
  ],
  [OnDeviceModelFeatures.Translations]: ["browser.translations.enable"],
  [OnDeviceModelFeatures.SidebarChatbot]: [
    "browser.ml.chat.provider",
    "browser.ml.chat.enabled",
  ],
  [OnDeviceModelFeatures.SmartWindow]: [
    "browser.smartwindow.enabled",
    "browser.smartwindow.tos.consentTime",
    // makeAiControlSetting's get() calls AIWindow.isBlocked which reads a
    // cached value of this pref. Without this entry get() can run before
    // AIWindow's cache is refreshed since pref observers fire in
    // unpredictable order. This is triggered e.g. when UITour overrides
    // this pref externally.
    "browser.ai.control.smartWindow",
  ],
  // Speech recognition has no separate feature pref: the AI Controls pref is
  // the source of truth, and the C++ SpeechRecognition implementation reads it
  // directly to gate available()/install()/start(). Observe the control pref so
  // the AI Controls UI reflects state changes; no JS teardown is needed.
  [OnDeviceModelFeatures.SpeechRecognition]: [
    "browser.ai.control.speechRecognition",
  ],
  [OnDeviceModelFeatures.GeneratedWidgets]: [
    "browser.widgets.generated.enabled",
  ],
});

export const OnDeviceModelManager = {
  features: OnDeviceModelFeatures,
  /** @type {Map<OnDeviceModelFeaturesEnum, Set<string>>} */
  prefsByFeature: new Map(),
  globalStates: AiControlGlobalStates,

  init() {
    for (let [feature, prefs] of Object.entries(FeaturePrefs)) {
      this.prefsByFeature.set(
        /** @type {OnDeviceModelFeaturesEnum} */ (feature),
        new Set(prefs)
      );
    }
    let allPrefs = Object.values(FeaturePrefs).flat();
    for (let pref of new Set(allPrefs)) {
      // addObserver matches by prefix, so skip prefs already covered by a
      // shorter observed pref to avoid notifying twice for one change.
      if (!allPrefs.some(other => other != pref && pref.startsWith(other))) {
        Services.prefs.addObserver(pref, this);
      }
    }
  },

  /**
   * @param {nsISupports} _
   * @param {string} __
   * @param {string} data
   */
  observe(_, __, data) {
    for (let feature in FeaturePrefs) {
      if (
        this.prefsByFeature
          .get(/** @type {OnDeviceModelFeaturesEnum} */ (feature))
          .has(data)
      ) {
        // Ensure feature pref listeners trigger before we notify the change.
        Promise.resolve().then(() =>
          Services.obs.notifyObservers(
            null,
            "OnDeviceModelManagerChange",
            feature
          )
        );
      }
    }
  },

  /**
   * Get an {@link AIFeature} for a feature id.
   *
   * @param {OnDeviceModelFeaturesEnum} feature
   * @returns {typeof AIFeature}
   */
  getAIFeature(feature) {
    switch (feature) {
      case OnDeviceModelFeatures.KeyPoints:
        // @ts-expect-error: LinkPreview implements more than AIFeature
        return lazy.LinkPreview;
      case OnDeviceModelFeatures.PdfAltText:
        return lazy.PdfJsGuessAltTextFeature;
      case OnDeviceModelFeatures.TabGroups:
        // @ts-expect-error: SmartTabGroupingManager implements more than AIFeature
        return lazy.SmartTabGroupingManager;
      case OnDeviceModelFeatures.Translations:
        return lazy.TranslationsFeature;
      case OnDeviceModelFeatures.SidebarChatbot:
        return lazy.GenAI;
      case OnDeviceModelFeatures.SmartWindow:
        return lazy.AIWindow;
      case OnDeviceModelFeatures.SpeechRecognition:
        return lazy.SpeechRecognitionFeature;
      case OnDeviceModelFeatures.GeneratedWidgets:
        return lazy.GeneratedWidgetsFeature;
      default:
        throw new Error(`Unknown feature "${feature}"`);
    }
  },

  /**
   * Get the feature pref to store default/available/blocked user selection.
   *
   * @param {OnDeviceModelFeaturesEnum} feature
   */
  getFeaturePref(feature) {
    switch (feature) {
      case OnDeviceModelFeatures.KeyPoints:
        return "browser.ai.control.linkPreviewKeyPoints";
      case OnDeviceModelFeatures.PdfAltText:
        return "browser.ai.control.pdfjsAltText";
      case OnDeviceModelFeatures.TabGroups:
        return "browser.ai.control.smartTabGroups";
      case OnDeviceModelFeatures.Translations:
        return "browser.ai.control.translations";
      case OnDeviceModelFeatures.SidebarChatbot:
        return "browser.ai.control.sidebarChatbot";
      case OnDeviceModelFeatures.SmartWindow:
        return "browser.ai.control.smartWindow";
      case OnDeviceModelFeatures.SpeechRecognition:
        return "browser.ai.control.speechRecognition";
      case OnDeviceModelFeatures.GeneratedWidgets:
        return "browser.ai.control.generatedWidgets";
      default:
        throw new Error(`Unknown feature "${feature}"`);
    }
  },

  /**
   * Check if a feature is allowed (by policy, locale restrictions, etc).
   *
   * @param {OnDeviceModelFeaturesEnum} feature
   */
  isAllowed(feature) {
    return this.getAIFeature(feature).isAllowed;
  },

  /**
   * Check if a feature has a distinct enabled state in AI Controls.
   *
   * @param {OnDeviceModelFeaturesEnum} feature
   */
  hasDistinctEnabledState(feature) {
    return this.getAIFeature(feature).hasDistinctEnabledState;
  },

  /**
   * Check if a feature is enabled (visible and opted-in).
   *
   * @param {OnDeviceModelFeaturesEnum} feature
   */
  isEnabled(feature) {
    return this.getAIFeature(feature).isEnabled;
  },

  /**
   * Check if a feature is blocked (UI hidden, models removed).
   *
   * @param {OnDeviceModelFeaturesEnum} feature
   */
  isBlocked(feature) {
    return this.getAIFeature(feature).isBlocked;
  },

  /**
   * Check if the current device can run a feature.
   *
   * @param {OnDeviceModelFeaturesEnum} feature
   */
  canRunOnDevice(feature) {
    return this.getAIFeature(feature).canRunOnDevice;
  },

  /**
   * Get the derived AI Controls state for a feature.
   *
   * @param {OnDeviceModelFeaturesEnum} feature
   */
  getAiControlState(feature) {
    return this.getAIFeature(feature).aiControlState;
  },

  /**
   * Check if a feature is managed by enterprise policy.
   *
   * @param {OnDeviceModelFeaturesEnum} feature
   */
  isManagedByPolicy(feature) {
    return this.getAIFeature(feature).isManagedByPolicy;
  },

  /**
   * Make a feature available (reset to default state).
   *
   * @param {OnDeviceModelFeaturesEnum} feature The feature key to make available.
   */
  async makeAvailable(feature) {
    if (this.isManagedByPolicy(feature)) {
      return;
    }
    Services.prefs.clearUserPref(this.getFeaturePref(feature));
    await this.getAIFeature(feature).makeAvailable();
  },

  /**
   * Enable a feature (show its UI, parent feature, opt-in).
   *
   * @param {OnDeviceModelFeaturesEnum} feature The feature key to enable.
   */
  async enable(feature) {
    if (this.isManagedByPolicy(feature)) {
      return;
    }
    Services.prefs.setStringPref(this.getFeaturePref(feature), "enabled");
    await this.getAIFeature(feature).enable();
  },

  /**
   * Block a feature (hide UI, remove models).
   *
   * @param {OnDeviceModelFeaturesEnum} feature The feature key to block.
   */
  async block(feature) {
    if (this.isManagedByPolicy(feature)) {
      return;
    }
    Services.prefs.setStringPref(this.getFeaturePref(feature), "blocked");
    await this.getAIFeature(feature).block();
  },

  /**
   * Block all AI features, or reset them to available.
   *
   * @param {AiControlGlobalStatesEnum} state
   */
  async updateAiControlDefault(state) {
    if (!Object.values(AiControlGlobalStates).includes(state)) {
      throw new Error(`Invalid AI control state: ${state}`);
    }
    let isBlocked = state == AiControlGlobalStates.blocked;
    let updates = [];
    for (let feature of Object.values(this.features)) {
      if (isBlocked) {
        // Reset to default (blocked) state unless it was already blocked.
        updates.push(this.block(feature));
      } else if (!this.isEnabled(feature)) {
        // Reset to default (available) state unless it was manually enabled.
        updates.push(this.makeAvailable(feature));
      }
    }
    Services.prefs.setStringPref("browser.ai.control.default", state);

    // There's no feature-specific dropdown for extensions since it's still a
    // trial feature, so just turn it off/on based on the global switch.
    Services.prefs.setBoolPref("extensions.ml.enabled", !isBlocked);

    let results = await Promise.allSettled(updates);
    for (let result of results) {
      if (result.status == "rejected") {
        console.error("Failed to update AI feature:", result.reason);
      }
    }
  },
};

OnDeviceModelManager.init();
