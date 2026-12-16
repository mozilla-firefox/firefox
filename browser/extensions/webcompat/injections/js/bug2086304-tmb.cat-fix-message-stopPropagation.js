/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/**
 * Bug 2086304 - map tiles are never loaded on the journey planner.
 *
 * The site's Marko runtime calls stopPropagation() in a capturing "message"
 * listener on window. Per the DOM spec this prevents the non-capturing
 * "message" listeners on window from running, including the one used by the
 * site's setImmediate polyfill, which OpenLayers needs to load map tiles.
 * Chrome and Safari still run them, so we register a capturing "message"
 * listener on window before the site does, and make stopPropagation() a no-op
 * on each message event it sees.
 */

{
  const ENABLED_MESSAGE =
    "Event.stopPropagation() has been altered for message events on window for compatibility reasons. See https://bugzil.la/2086304 for details.";

  let logged = false;
  const noopStopPropagation = () => {
    if (!logged) {
      logged = true;
      console.info(ENABLED_MESSAGE);
    }
  };

  window.addEventListener(
    "message",
    e => {
      e.stopPropagation = noopStopPropagation;
    },
    true
  );
}
