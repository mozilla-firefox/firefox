/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const CHAT_PROVIDER_PREF = "browser.ml.chat.provider";

add_task(async function test_SET_SIDEBAR_CHAT_PROVIDER() {
  // Hide the sidebar so this doesn't fail on repeated tests
  if (SidebarController.launcherVisible) {
    await SidebarController.handleToolbarButtonClick();
  }

  ok(!SidebarController.launcherVisible, "Sidebar initially closed");

  await SMATestUtils.executeAndValidateAction({
    type: "SET_SIDEBAR_CHAT_PROVIDER",
    data: {
      value: "http://localhost:8080",
    },
  });

  ok(SidebarController.launcherVisible, "Now open");
  Assert.equal(
    Services.prefs.getStringPref(CHAT_PROVIDER_PREF),
    "http://localhost:8080",
    "Chat provider is set to the correct value"
  );

  await SMATestUtils.executeAndValidateAction({
    type: "SET_SIDEBAR_CHAT_PROVIDER",
    data: {
      value: "",
    },
  });

  Assert.ok(
    !Services.prefs.prefHasUserValue(CHAT_PROVIDER_PREF),
    "Chat provider is unset"
  );

  await Services.prefs.clearUserPref(CHAT_PROVIDER_PREF);
  SidebarController.hide();
});
