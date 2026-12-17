/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/**
 * Bug 2106503 - Page replaced by "A new version of this page is ready" on reload.
 *
 * Firefox fires a spurious error event on <link rel="preload" as="script">
 * when the script is served from the in-memory script cache (bug 2100087).
 * The site listens for error events on Next.js chunk resources and replaces
 * the whole page with a "new version" message. We stop error events from
 * script preload links reaching the site's handler; actual script loading is
 * unaffected, and real chunk failures still surface on the <script> elements.
 */

if (!window.__firefoxWebCompatFixBug2106503) {
  Object.defineProperty(window, "__firefoxWebCompatFixBug2106503", {
    configurable: false,
    value: true,
  });

  let logged = false;
  window.addEventListener(
    "error",
    e => {
      const { target } = e;
      if (
        !e.isTrusted ||
        !(target instanceof HTMLLinkElement) ||
        target.relList?.contains("preload") !== true ||
        target.as !== "script"
      ) {
        return;
      }
      e.stopImmediatePropagation();
      if (!logged) {
        logged = true;
        console.info(
          "Script preload error events have been suppressed for compatibility reasons. See https://bugzil.la/2106503 for details."
        );
      }
    },
    true
  );
}
