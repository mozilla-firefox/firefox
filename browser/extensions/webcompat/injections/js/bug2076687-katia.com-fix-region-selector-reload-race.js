/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/**
 * Bug 2076687 - katia.com region/country selector keeps reopening.
 *
 * The OK button of the "Région / Pays" modal is wrapped in an <a href="">
 * whose onclick calls SelectPais_2(), which saves the choice in a cookie and
 * reloads the page only once an async request completes. The empty href also
 * reloads the page right away, which in Firefox aborts that request before
 * the cookie is set, so the modal reappears forever. We prevent the anchor's
 * default navigation so the site's own reload can happen.
 */

document.addEventListener(
  "click",
  e => {
    const link = e.target?.closest?.('a[onclick*="SelectPais_2"]');
    if (link && !link.getAttribute("href")) {
      e.preventDefault();
      console.info(
        "Region selector link navigation has been prevented for compatibility reasons. See https://bugzil.la/2076687 for details."
      );
    }
  },
  true
);
