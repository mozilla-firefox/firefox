/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/**
 * Bug 2052223 - The login pop-up is not automatically triggered.
 *
 * The site inserts the sign-in widget script with async=true, followed by
 * the account widget script with async=false.  The account widget expects
 * window.FrontCompteApiData, which the sign-in widget defines, so if the
 * account widget runs first it throws and the login pop-up never shows.
 * We insert the sign-in widget with async=false so it runs in order.
 */

if (!window.__firefoxWebCompatFixBug2052223) {
  Object.defineProperty(window, "__firefoxWebCompatFixBug2052223", {
    configurable: false,
    value: true,
  });

  const { appendChild } = Node.prototype;
  Node.prototype.appendChild = function (node) {
    if (
      node instanceof HTMLScriptElement &&
      node.src.endsWith(
        "/widget-signin/fdj/default/app.widget-signin-fdj-default.js"
      )
    ) {
      node.async = false;
      console.info(
        "The FDJ sign-in widget script has been loaded in order for compatibility reasons. See https://bugzil.la/2052223 for details."
      );
    }
    return appendChild.call(this, node);
  };
}
