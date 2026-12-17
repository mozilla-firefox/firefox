/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

{
  const KEY = "BROWSER_COOLDOWN_DATE";
  let date = localStorage.getItem(KEY);

  if (date) {
    try {
      date = new Date(JSON.parse(date));
    } catch (_) {}
  }

  if (!date || isNaN(date) || Date.now() - date > 7 * 24 * 60 * 60 * 1000) {
    localStorage.setItem(KEY, JSON.stringify(new Date().toString()));
    console.info(
      "The Chrome browser warning has been suppressed for compatibility reasons. See https://bugzil.la/1903487 for details."
    );
  }
}
