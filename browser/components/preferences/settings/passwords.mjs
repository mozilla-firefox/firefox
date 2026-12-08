/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";

Preferences.addAll([
  { id: "signon.rememberSignons", type: "bool" },
  { id: "signon.firefoxRelay.feature", type: "string" },
]);

export const SAVE_PASSWORDS = "savePasswords";

Preferences.addSetting({
  id: SAVE_PASSWORDS,
  pref: "signon.rememberSignons",
  controllingExtensionInfo: {
    storeId: "services.passwordSavingEnabled",
    l10nId: "extension-controlling-password-saving-noicon",
  },
});
