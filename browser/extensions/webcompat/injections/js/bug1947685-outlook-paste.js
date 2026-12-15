/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/**
 * Outlook only enables the context menu Paste for Safari, or when a
 * clipboard-read permission query succeeds (which it skips for Firefox).
 * Present a Safari userAgent, and only allow the first clipboard.read()
 * after a click, so Outlook's speculative reads (on context menu open and on
 * every paste event) don't show Firefox's Paste button.
 */

if (!window.__firefoxWebCompatFixBug1947685) {
  Object.defineProperty(window, "__firefoxWebCompatFixBug1947685", {
    configurable: false,
    value: true,
  });

  console.info(
    "navigator.userAgent and navigator.clipboard.read have been altered for compatibility reasons. See https://bugzil.la/1947685 for details."
  );

  const SAFARI_UA =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15";

  const nav = Object.getPrototypeOf(navigator);
  const ua = Object.getOwnPropertyDescriptor(nav, "userAgent");
  ua.get = () => SAFARI_UA;
  Object.defineProperty(nav, "userAgent", ua);

  const READ_WINDOW_MS = 1500;
  let lastClick = -Infinity;
  document.addEventListener(
    "click",
    event => {
      if (event.isTrusted) {
        lastClick = performance.now();
      }
    },
    true
  );
  for (const type of ["paste", "keydown"]) {
    window.addEventListener(
      type,
      () => {
        lastClick = -Infinity;
      },
      true
    );
  }

  const originalRead = navigator.clipboard.read.bind(navigator.clipboard);
  Object.defineProperty(navigator.clipboard, "read", {
    configurable: true,
    value() {
      if (performance.now() - lastClick > READ_WINDOW_MS) {
        return Promise.resolve([]);
      }
      lastClick = -Infinity;
      return originalRead();
    },
  });
}
