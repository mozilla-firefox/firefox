/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/**
 * Bug 2094490 - Accordions on the Java downloads page do not open.
 *
 * The page includes the same async jQuery script twice, and the first copy's
 * onload handler inserts scripts which add plugins to window.jQuery.  When
 * those plugin scripts run before the second copy of jQuery, the second copy
 * replaces window.jQuery with an instance that lacks the plugins.  We ignore
 * attempts to replace a jQuery with another instance of the same version.
 */

if (!window.__firefoxWebCompatFixBug2094490) {
  Object.defineProperty(window, "__firefoxWebCompatFixBug2094490", {
    configurable: false,
    value: true,
  });

  const isSameJQuery = (current, replacement) =>
    current &&
    replacement &&
    current !== replacement &&
    current.fn?.jquery &&
    current.fn.jquery === replacement.fn?.jquery;

  let logged = false;
  for (const name of ["jQuery", "$"]) {
    let value = window[name];
    Object.defineProperty(window, name, {
      configurable: true,
      enumerable: true,
      get: () => value,
      set: replacement => {
        if (isSameJQuery(value, replacement)) {
          if (!logged) {
            logged = true;
            console.info(
              "A duplicate copy of jQuery was prevented from replacing the first one for compatibility reasons. See https://bugzil.la/2094490 for details."
            );
          }
          return;
        }
        value = replacement;
      },
    });
  }
}
