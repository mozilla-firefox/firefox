/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/**
 * Bug 2090934 - Fix slow mouse wheel scrolling on stg-lwuria.elementor.cloud
 *
 * The site's "smooth scroll" script hijacks DOMMouseScroll events in Firefox
 * and animates the scroll position itself, but the animation is cancelled
 * almost immediately, so the page barely moves. Preventing that listener
 * from being added lets Firefox scroll the page natively.
 */

{
  const { addEventListener } = window;
  window.addEventListener = function (type, listener, options) {
    if (
      type === "DOMMouseScroll" &&
      listener &&
      listener === window.smooth_scroll_listener
    ) {
      console.info(
        "The site's smooth scrolling has been disabled for compatibility reasons. See https://bugzil.la/2090934 for details."
      );
      return undefined;
    }
    return addEventListener.call(this, type, listener, options);
  };
}
