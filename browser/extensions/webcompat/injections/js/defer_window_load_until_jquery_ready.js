/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

if (document.readyState != "loaded") {
  let deferred = false;
  window.__webcompat = (window.__webcompat ?? new Set()).add(
    "window.load deferred until jQuery is ready"
  );
  window.addEventListener(
    "load",
    e => {
      if (deferred || !e.isTrusted || e.target !== document || !window.jQuery) {
        return;
      }
      deferred = true;
      e.stopImmediatePropagation();
      window.jQuery(() => {
        window.dispatchEvent(new Event("load"));
      });
    },
    true
  );
}
