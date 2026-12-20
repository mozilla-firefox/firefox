/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { DefaultBrowserHelper } from "chrome://browser/content/preferences/DefaultBrowserHelper.mjs";

/**
 * The id of the setting with the OS default-browser state, shared by the
 * Preferences panes that show it. Add it to a setting's deps to update that
 * setting when the state changes. Its value is null until the first check
 * finishes.
 */
export const DEFAULT_BROWSER_SETTING_ID = "isDefaultBrowser";

/** @type {boolean | null} */
let isDefault = null;

Preferences.addSetting({
  id: DEFAULT_BROWSER_SETTING_ID,
  setup: emitChange => {
    if (!DefaultBrowserHelper.canCheck) {
      // Nothing to check, so we're not the default.
      isDefault = false;
      return undefined;
    }
    const controller = new AbortController();
    DefaultBrowserHelper.pollForDefaultChanges(value => {
      isDefault = value;
      emitChange();
    }, controller.signal).catch(console.error);
    return () => controller.abort();
  },
  get: () => isDefault,
});
