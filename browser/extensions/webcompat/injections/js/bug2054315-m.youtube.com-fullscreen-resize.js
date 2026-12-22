/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/**
 * Bug 2054315 - vertical videos are not sized correctly in fullscreen
 *
 * YouTube sizes its video on window resize events, using the size of
 * #movie_player.  On Android, our viewport resize and even fullscreenchange
 * happen before #movie_player has grown to its fullscreen size, so YouTube
 * measures the old player size and keeps the video small.  Dispatching a
 * resize whenever the player's size changes while in fullscreen lets YouTube
 * measure the correct size.
 */

if (!window.__firefoxWebCompatFixBug2054315) {
  Object.defineProperty(window, "__firefoxWebCompatFixBug2054315", {
    configurable: false,
    value: true,
  });

  console.info(
    "Extra resize events are dispatched while in fullscreen for compatibility reasons. See https://bugzil.la/2054315 for details."
  );

  let observer;
  document.addEventListener("fullscreenchange", () => {
    observer?.disconnect();
    observer = undefined;
    const player =
      document.fullscreenElement && document.querySelector("#movie_player");
    if (player) {
      observer = new ResizeObserver(() =>
        window.dispatchEvent(new Event("resize"))
      );
      observer.observe(player);
    }
  });
}
