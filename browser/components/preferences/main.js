/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

/* import-globals-from preferences.js */
/* import-globals-from /browser/base/content/aboutDialog-appUpdater.js */

/**
 * @import { Setting } from "chrome://global/content/preferences/Setting.mjs"
 */

/**
 * Imports a module into this window's global.
 *
 * These imports spin the event loop until the module graph has been fetched, so
 * the tab can be closed while one of them is in flight. Once that has happened
 * there is nothing left to set up, and evaluating the top level code of another
 * module against the torn down window only produces errors, so stop importing.
 *
 * @param {string} uri
 * @returns {object}
 */
function importIntoWindow(uri) {
  if (window.closed) {
    return {};
  }
  return ChromeUtils.importESModule(uri, { global: "current" });
}

ChromeUtils.defineESModuleGetters(this, {
  BackgroundUpdate: "resource://gre/modules/BackgroundUpdate.sys.mjs",
  UpdateListener: "resource://gre/modules/UpdateListener.sys.mjs",
  TranslationsParent: "resource://gre/actors/TranslationsParent.sys.mjs",
});

importIntoWindow(
  "chrome://browser/content/preferences/config/accessibility.mjs"
);
importIntoWindow(
  "chrome://browser/content/preferences/config/about-firefox.mjs"
);
importIntoWindow("chrome://browser/content/preferences/config/appearance.mjs");
importIntoWindow("chrome://browser/content/preferences/config/languages.mjs");
importIntoWindow(
  "chrome://browser/content/preferences/config/tabs-browsing.mjs"
);

/**
 * @param {Setting} featureSetting
 * @param {Setting} defaultSetting
 */
function canShowAiFeature(featureSetting, defaultSetting) {
  return (
    featureSetting.value != "blocked" &&
    !(featureSetting.value == "default" && defaultSetting.value == "blocked")
  );
}

Preferences.addAll([
  // Startup
  { id: "browser.privatebrowsing.autostart", type: "bool" },
]);

Preferences.addSetting({
  id: "privateBrowsingAutoStart",
  pref: "browser.privatebrowsing.autostart",
});

/**
 * @param {string} id - ID of {@link SettingGroup} custom element.
 */
function initSettingGroup(id) {
  /** @type {SettingGroup[]} */
  let groups = document.querySelectorAll(`setting-group[groupid=${id}]`);
  let config;
  try {
    config = SettingGroupManager.get(id);
  } catch (e) {
    // Downstream browsers (e.g. Tor) may exclude extensions that
    // register some setting groups. Treat missing as no-op, not error.
    config = null;
  }
  for (let group of groups) {
    if (group && config) {
      if (config.inProgress && !srdSectionEnabled(id)) {
        group.remove();
      }
      group.config = config;
      group.getSetting = Preferences.getSetting.bind(Preferences);
      group.srdEnabled = srdSectionPrefs.all;
    }
  }
}
