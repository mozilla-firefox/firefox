/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/**
 * Bug 2090027 - Videos do not play and show a playback error
 *
 * Some HLS playlists are listed as video/mp4 in the player config, so the
 * player hands them to a <video> element rather than to hls.js.  That only
 * works in browsers with native HLS support.  Correcting the type makes the
 * player choose hls.js.
 */

{
  console.info(
    "JSON.parse has been altered for compatibility reasons. See https://bugzil.la/2090027 for details."
  );

  const { parse } = JSON;
  const fixMimeType = (_, value) => {
    if (value?.mimeType === "video/mp4" && /\.m3u8($|\?)/.test(value.url)) {
      value.mimeType = "application/vnd.apple.mpegurl";
    }
    return value;
  };
  JSON.parse = function (text, reviver) {
    if (!reviver && typeof text == "string" && text.includes(".m3u8")) {
      return parse(text, fixMimeType);
    }
    return parse(text, reviver);
  };
}
