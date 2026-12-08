/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this file,
 * You can obtain one at http://mozilla.org/MPL/2.0/. */

import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";

Preferences.addAll([
  { id: "dom.disable_open_during_load", type: "bool" },
  { id: "xpinstall.whitelist.required", type: "bool" },
]);

export const POPUP_POLICY = "popupPolicy";
export const WARN_ADDON_INSTALL = "warnAddonInstall";

Preferences.addSetting({
  id: POPUP_POLICY,
  pref: "dom.disable_open_during_load",
});

Preferences.addSetting({
  id: WARN_ADDON_INSTALL,
  pref: "xpinstall.whitelist.required",
});
