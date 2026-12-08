/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/**
 * Bug 1851177 - search.yahoo.com voice search
 *
 * Yahoo's voice search only wires up its button if window.chrome exists, and
 * then unconditionally references webkitSpeechRecognitionEvent, which we do
 * not expose.  Alias it to SpeechRecognitionEvent.  window.chrome is provided
 * by define_minimal_window_chrome.js, which this intervention also loads
 * alongside its Chrome UA override.
 */

if (!window.webkitSpeechRecognitionEvent && window.SpeechRecognitionEvent) {
  window.webkitSpeechRecognitionEvent = window.SpeechRecognitionEvent;
  console.info(
    "webkitSpeechRecognitionEvent has been defined for compatibility reasons. See https://bugzil.la/1851177 for details."
  );
}
