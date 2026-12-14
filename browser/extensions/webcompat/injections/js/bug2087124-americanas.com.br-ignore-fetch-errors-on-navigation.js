/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/**
 * Bug 2087124 - login page is stuck in an infinite loading loop
 *
 * The Next.js login page redirects to /api/io/login while its router is still
 * fetching route assets. Firefox cancels those fetches as soon as the
 * navigation starts, and Next.js treats the resulting NetworkError as a
 * missing asset, hard-navigating back to /login, which replaces the pending
 * navigation and loops forever. Chrome keeps the fetches alive until the new
 * document commits. Here we keep fetches which fail after the page started
 * navigating away pending instead of rejecting them.
 */

if (!window.__firefoxWebCompatFixBug2087124) {
  Object.defineProperty(window, "__firefoxWebCompatFixBug2087124", {
    configurable: false,
    value: true,
  });

  let navigatingAway = false;
  window.addEventListener("beforeunload", () => {
    navigatingAway = true;
  });

  const { fetch } = window;
  window.fetch = function () {
    return fetch.apply(this, arguments).catch(err => {
      if (navigatingAway && err?.name === "TypeError") {
        console.info(
          "A fetch failure during navigation has been ignored for compatibility reasons. See https://bugzil.la/2087124 for details."
        );
        return new Promise(() => {});
      }
      throw err;
    });
  };
}
