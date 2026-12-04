/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const CHAT_SIDEBAR_PREF = "browser.ml.chat.openSidebarOnProviderChange";

add_task(async function test_SET_SIDEBAR_CHAT_PROVIDER() {
  Assert.ok(
    !Services.prefs.prefHasUserValue(CHAT_SIDEBAR_PREF),
    "Pref has no default value"
  );

  await SMATestUtils.executeAndValidateAction({
    type: "SUPPRESS_CHAT_SIDEBAR",
  });

  Assert.equal(
    Services.prefs.getBoolPref(CHAT_SIDEBAR_PREF),
    false,
    "Pref is set to false"
  );

  await Services.prefs.clearUserPref(CHAT_SIDEBAR_PREF);
});
