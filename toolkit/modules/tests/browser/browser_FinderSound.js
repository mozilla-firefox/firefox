/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const kEnabledPref = "accessibility.typeaheadfind.enablesound";
const kSoundURLPref = "accessibility.typeaheadfind.soundURL";
const kWrappedSoundURLPref = "accessibility.typeaheadfind.wrappedSoundURL";
const kClassicSoundURL = "chrome://global/content/notfound.wav";

const { resetSound, playSound } = ChromeUtils.importESModule(
  "resource://gre/modules/FinderSound.sys.mjs"
);
const { sinon } = ChromeUtils.importESModule(
  "resource://testing-common/Sinon.sys.mjs"
);

const MockSound = SpecialPowers.MockSound;

let playSpy;

function resetPlayed() {
  MockSound.reset();
  playSpy.resetHistory();
}

function played() {
  return [
    ...MockSound.played,
    ...playSpy.thisValues.map(audio => `(uri)${audio.src}`),
  ];
}

function consoleErrorObserved(text) {
  return TestUtils.consoleMessageObserved(msg =>
    String(msg.wrappedJSObject.arguments[0]).includes(text)
  );
}

add_setup(() => {
  MockSound.init();
  resetSound();
  playSpy = sinon.spy(HTMLMediaElement.prototype, "play");
  registerCleanupFunction(() => {
    playSpy.restore();
    MockSound.cleanup();
  });
});

add_task(async function test_notfound_sound_with_preferences() {
  await SpecialPowers.pushPrefEnv({
    set: [
      [kSoundURLPref, "beep"],
      [kWrappedSoundURLPref, ""],
      [kEnabledPref, true],
    ],
  }); // default value

  resetPlayed();
  playSound("not-found", window);
  SimpleTest.isDeeply(played(), ["beep"], '"beep" notfound sound');

  await SpecialPowers.pushPrefEnv({
    set: [[kSoundURLPref, "default"]],
  });
  resetPlayed();
  playSound("not-found", window);
  SimpleTest.isDeeply(
    played(),
    [`(uri)${kClassicSoundURL}`],
    '"default" notfound sound is a built-in wav'
  );

  await SpecialPowers.pushPrefEnv({
    set: [[kSoundURLPref, ""]],
  });
  resetPlayed();
  playSound("not-found", window);
  SimpleTest.isDeeply(played(), [], "Empty notfound sound plays nothing");

  await SpecialPowers.pushPrefEnv({
    set: [
      [kSoundURLPref, "beep"],
      [kEnabledPref, false],
    ],
  });
  resetPlayed();
  playSound("not-found", window);
  SimpleTest.isDeeply(
    played(),
    [],
    "Disable sound completely (testing: not-found)"
  );
});

add_task(async function test_wrapped_sound_with_preferences() {
  await SpecialPowers.pushPrefEnv({
    set: [
      [kSoundURLPref, "beep"],
      [kWrappedSoundURLPref, ""],
      [kEnabledPref, true],
    ],
  }); // default value

  resetPlayed();
  playSound("wrapped", window);
  SimpleTest.isDeeply(played(), [], "No wrapped sound by default");

  await SpecialPowers.pushPrefEnv({
    set: [[kWrappedSoundURLPref, "beep"]],
  });
  resetPlayed();
  playSound("wrapped", window);
  SimpleTest.isDeeply(played(), ["beep"], '"beep" wrapped sound');

  await SpecialPowers.pushPrefEnv({
    set: [[kWrappedSoundURLPref, "default"]],
  });
  resetPlayed();
  playSound("wrapped", window);
  SimpleTest.isDeeply(
    played(),
    [`(uri)${kClassicSoundURL}`],
    '"default" wrapped sound is a built-in wav'
  );

  await SpecialPowers.pushPrefEnv({
    set: [[kWrappedSoundURLPref, ""]],
  });
  resetPlayed();
  playSound("wrapped", window);
  SimpleTest.isDeeply(played(), [], "Empty wrapped sound plays nothing");

  await SpecialPowers.pushPrefEnv({
    set: [
      [kWrappedSoundURLPref, "beep"],
      [kEnabledPref, false],
    ],
  });
  resetPlayed();
  playSound("wrapped", window);
  SimpleTest.isDeeply(
    played(),
    [],
    "Disable sound completely (testing: wrapped)"
  );
});

add_task(async function test_sound_file() {
  const kOtherSoundURL = `${kClassicSoundURL}?wrapped`;

  await SpecialPowers.pushPrefEnv({
    set: [
      [kSoundURLPref, kClassicSoundURL],
      [kWrappedSoundURLPref, kOtherSoundURL],
      [kEnabledPref, true],
    ],
  });

  resetPlayed();
  playSound("not-found", window);
  SimpleTest.isDeeply(
    played(),
    [`(uri)${kClassicSoundURL}`],
    "Sound file URL is played"
  );
  await playSpy.lastCall.returnValue;
  ok(true, "Sound file is allowed to play in chrome window");

  resetPlayed();
  playSound("not-found", window);
  playSound("wrapped", window);
  playSound("not-found", window);
  SimpleTest.isDeeply(
    played(),
    [
      `(uri)${kClassicSoundURL}`,
      `(uri)${kOtherSoundURL}`,
      `(uri)${kClassicSoundURL}`,
    ],
    "Different sound files for not-found and wrapped"
  );
  is(
    playSpy.thisValues[0],
    playSpy.thisValues[2],
    "Audio element is reused for the same sound file"
  );

  let errorLogged = consoleErrorObserved("FinderSound: no window");
  resetPlayed();
  playSound("not-found", null);
  SimpleTest.isDeeply(played(), [], "No sound file played without a window");
  await errorLogged;
  ok(true, "Error is logged without a window");

  await SpecialPowers.pushPrefEnv({
    set: [[kSoundURLPref, "notfound.wav"]],
  });
  errorLogged = consoleErrorObserved("FinderSound: invalid sound URL");
  resetPlayed();
  playSound("not-found", window);
  SimpleTest.isDeeply(played(), [], "Relative URL plays nothing");
  await errorLogged;
  ok(true, "Error is logged for relative URL");
});
