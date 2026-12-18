/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";

export const PRIVATE_BROWSING_AUTO_START_PREF =
  "browser.privatebrowsing.autostart";
export const PRIVATE_BROWSING_AUTO_START = "privateBrowsingAutoStartPref";

Preferences.addAll([{ id: PRIVATE_BROWSING_AUTO_START_PREF, type: "bool" }]);

Preferences.addSetting({
  id: PRIVATE_BROWSING_AUTO_START,
  pref: PRIVATE_BROWSING_AUTO_START_PREF,
});
