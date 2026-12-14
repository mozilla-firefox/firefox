/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/**
 * Bug 2098513 - CSS does not load
 *
 * The site loads its stylesheets asynchronously with
 * <link rel=preload as=style onload="this.rel='stylesheet'">. The theme
 * stylesheet has a broken @import, which makes Firefox fire an error event
 * on the preload instead of a load event, so it is never applied. We apply
 * such stylesheets anyway when their preload fails.
 */

window.addEventListener(
  "error",
  ({ target }) => {
    if (
      target?.localName === "link" &&
      target.rel === "preload" &&
      target.as === "style" &&
      target.hasAttribute("data-rocket-async")
    ) {
      target.rel = "stylesheet";
      console.info(
        "A failed stylesheet preload has been applied for compatibility reasons. See https://bugzil.la/2098513 for details."
      );
    }
  },
  true
);
