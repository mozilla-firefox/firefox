/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

"use strict";

/**
 * Bug 2102410 - Voice input for Chinese shows "Need permission to use
 * microphone." without prompting.
 *
 * The site sets SpeechRecognition.lang to Chrome's cmn-Hans-CN or
 * cmn-Hant-TW, which Firefox's on-device models don't recognize, so
 * start() fails with service-not-allowed before asking for the microphone.
 * Map those tags to zh-CN and zh-TW.
 */

if (!window.__firefoxWebCompatFixBug2102410) {
  Object.defineProperty(window, "__firefoxWebCompatFixBug2102410", {
    configurable: false,
    value: true,
  });

  const proto = window.SpeechRecognition.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, "lang");
  const { set } = descriptor;
  let logged = false;

  descriptor.set = function (lang) {
    const str = String(lang);
    const mapped = str.replace(/^cmn-Han[st]-/i, "zh-");
    if (mapped !== str && !logged) {
      logged = true;
      console.info(
        "SpeechRecognition.lang has been altered for compatibility reasons. See https://bugzil.la/2102410 for details."
      );
    }
    set.call(this, mapped);
  };

  Object.defineProperty(proto, "lang", descriptor);
}
