// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at http://mozilla.org/MPL/2.0/.

const kSoundEnabledPref = "accessibility.typeaheadfind.enablesound";
const kNotFoundSoundPref = "accessibility.typeaheadfind.soundURL";
const kWrappedSoundPref = "accessibility.typeaheadfind.wrappedSoundURL";
const kDefaultSoundURL = "chrome://global/content/notfound.wav";

import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = {};

XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "isSoundEnabled",
  kSoundEnabledPref,
  false
);

XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "notFoundSoundURL",
  kNotFoundSoundPref,
  ""
);

XPCOMUtils.defineLazyPreferenceGetter(
  lazy,
  "wrappedSoundURL",
  kWrappedSoundPref,
  ""
);

let gSound = null;
let gAudios = new WeakMap();

export function resetSound() {
  gSound = null;
  gAudios = new WeakMap();
}

export function initSound() {
  if (!gSound && lazy.isSoundEnabled) {
    try {
      gSound = Cc["@mozilla.org/sound;1"].getService(Ci.nsISound);
      gSound.init();
    } catch (ex) {}
  }
}

function playSoundURL(event, url, chromeWin) {
  let audios = gAudios.get(chromeWin);
  if (!audios) {
    audios = new Map();
    gAudios.set(chromeWin, audios);
  }
  let cached = audios.get(event);
  if (cached?.url != url) {
    cached = { url, audio: new chromeWin.Audio(url) };
    audios.set(event, cached);
  }
  cached.audio.currentTime = 0;
  cached.audio.play().catch(console.error);
}

export function playSound(event, chromeWin) {
  if (!lazy.isSoundEnabled) {
    return;
  }

  let soundUrl;

  switch (event) {
    case "not-found":
      soundUrl = lazy.notFoundSoundURL;
      break;
    case "wrapped":
      soundUrl = lazy.wrappedSoundURL;
      break;
    default:
      return;
  }

  if (soundUrl === "") {
    return;
  }

  if (soundUrl == "beep") {
    initSound();
    gSound?.beep();
    return;
  }

  if (!chromeWin) {
    console.error(`FinderSound: no window to play "${soundUrl}"`);
    return;
  }

  if (soundUrl == "default") {
    soundUrl = kDefaultSoundURL;
  } else if (!URL.canParse(soundUrl)) {
    console.error(`FinderSound: invalid sound URL "${soundUrl}"`);
    return;
  }

  playSoundURL(event, soundUrl, chromeWin);
}
