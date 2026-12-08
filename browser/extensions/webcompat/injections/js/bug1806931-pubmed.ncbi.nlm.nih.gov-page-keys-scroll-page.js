/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/**
 * Bug 1806931 - PageUp/PageDown do not scroll the page.
 *
 * The page focuses its single-line search box on load.  Firefox confines
 * PageUp/PageDown to the focused text control, so they do nothing until the
 * user moves focus elsewhere, while other browsers scroll the page.  We scroll
 * the page ourselves when one of those keys is pressed in a single-line text
 * input.
 */

if (!window.__firefoxWebCompatFixBug1806931) {
  Object.defineProperty(window, "__firefoxWebCompatFixBug1806931", {
    configurable: false,
    value: true,
  });

  const SINGLE_LINE_TEXT_TYPES = new Set([
    "email",
    "password",
    "search",
    "tel",
    "text",
    "url",
  ]);

  let logged = false;

  window.addEventListener(
    "keydown",
    event => {
      if (
        (event.key !== "PageDown" && event.key !== "PageUp") ||
        event.defaultPrevented ||
        event.isComposing ||
        event.shiftKey ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        !(event.target instanceof HTMLInputElement) ||
        !SINGLE_LINE_TEXT_TYPES.has(event.target.type)
      ) {
        return;
      }
      event.preventDefault();
      window.scrollByPages(event.key === "PageDown" ? 1 : -1, {
        behavior: "smooth",
      });
      if (!logged) {
        logged = true;
        console.info(
          "PageUp/PageDown in the search box were made to scroll the page for compatibility reasons. See https://bugzil.la/1806931 for details."
        );
      }
    },
    true
  );
}
