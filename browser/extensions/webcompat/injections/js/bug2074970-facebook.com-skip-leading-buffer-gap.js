/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/**
 * Bug 2074970 - Some recorded Facebook Live videos don't autoplay
 *
 * Some Facebook videos have an audio track whose edit list delays its
 * presentation by a few tens of milliseconds, so the media element's buffered
 * range starts slightly after 0 while currentTime is still 0.  Facebook's
 * player holds playbackRate at 0 while it considers itself buffering, and only
 * leaves that state once currentTime is inside a buffered range, which never
 * happens on its own.  Seek to the start of the first buffered range when
 * playback is sitting in such a small leading gap.
 */

const MAX_LEADING_GAP_SECONDS = 1;
// Seeks are rounded to whole microseconds, while buffered range edges may not
// be, so land slightly past the edge to be sure we end up inside the range.
const SEEK_PAST_EDGE_SECONDS = 0.001;

function skipLeadingBufferGap({ target }) {
  if (!(target instanceof HTMLMediaElement) || target.paused) {
    return;
  }
  const { buffered, currentTime } = target;
  if (!buffered.length) {
    return;
  }
  const start = buffered.start(0);
  if (currentTime < start && start - currentTime <= MAX_LEADING_GAP_SECONDS) {
    console.info(
      "Media currentTime has been altered for compatibility reasons. See https://bugzilla.mozilla.org/show_bug.cgi?id=2074970 for details."
    );
    target.currentTime = Math.min(
      start + SEEK_PAST_EDGE_SECONDS,
      buffered.end(0)
    );
  }
}

for (const type of ["canplay", "playing"]) {
  document.addEventListener(type, skipLeadingBufferGap, true);
}
