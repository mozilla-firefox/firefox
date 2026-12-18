/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

/** @import { Setting } from "chrome://global/content/preferences/Setting.mjs" */

import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";

Preferences.addAll([
  // AI Controls
  { id: "browser.ai.control.default", type: "string" },
  { id: "browser.ai.control.translations", type: "string" },
  { id: "browser.ai.control.pdfjsAltText", type: "string" },
  { id: "browser.ai.control.smartTabGroups", type: "string" },
  { id: "browser.ai.control.linkPreviewKeyPoints", type: "string" },
  { id: "browser.ai.control.speechRecognition", type: "string" },
  { id: "browser.ai.control.generatedWidgets", type: "string" },
  { id: "browser.ai.control.sidebarChatbot", type: "string" },
  { id: "browser.ai.control.smartWindow", type: "string" },
  { id: "browser.ml.chat.provider", type: "string" },
]);

export const AI_CONTROL_DEFAULT = "aiControlDefault";
export const AI_CONTROL_TRANSLATIONS = "aiControlTranslations";
export const AI_CONTROL_PDFJS_ALT_TEXT = "aiControlPdfjsAltText";
export const AI_CONTROL_SMART_TAB_GROUPS = "aiControlSmartTabGroups";
export const AI_CONTROL_LINK_PREVIEWS = "aiControlLinkPreviews";
export const AI_CONTROL_SIDEBAR_CHATBOT = "aiControlSidebarChatbot";
export const AI_CONTROL_SMART_WINDOW = "aiControlSmartWindow";
export const CHATBOT_PROVIDER = "chatbotProvider";

/**
 * @param {Setting} featureSetting
 * @param {Setting} defaultSetting
 */
export function canShowAiFeature(featureSetting, defaultSetting) {
  return (
    featureSetting.value != "blocked" &&
    !(featureSetting.value == "default" && defaultSetting.value == "blocked")
  );
}

// AI Control pref settings
Preferences.addSetting({
  id: AI_CONTROL_DEFAULT,
  pref: "browser.ai.control.default",
});

Preferences.addSetting({
  id: AI_CONTROL_TRANSLATIONS,
  pref: "browser.ai.control.translations",
});

Preferences.addSetting({
  id: AI_CONTROL_PDFJS_ALT_TEXT,
  pref: "browser.ai.control.pdfjsAltText",
});

Preferences.addSetting({
  id: AI_CONTROL_SMART_TAB_GROUPS,
  pref: "browser.ai.control.smartTabGroups",
});

Preferences.addSetting({
  id: AI_CONTROL_LINK_PREVIEWS,
  pref: "browser.ai.control.linkPreviewKeyPoints",
});

Preferences.addSetting({
  id: AI_CONTROL_SIDEBAR_CHATBOT,
  pref: "browser.ai.control.sidebarChatbot",
});

Preferences.addSetting({
  id: AI_CONTROL_SMART_WINDOW,
  pref: "browser.ai.control.smartWindow",
});

Preferences.addSetting({
  id: CHATBOT_PROVIDER,
  pref: "browser.ml.chat.provider",
});
