/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { Observers } = ChromeUtils.importESModule(
  "resource://services-common/observers.sys.mjs"
);

function getInfoBar(win) {
  return win.gNotificationBox.getNotificationWithValue("data-reporting");
}

add_task(async function test_info_bar_shows_and_closes_in_each_window() {
  let win = await BrowserTestUtils.openNewBrowserWindow();

  let completed = 0;
  let request = {
    onUserNotifyComplete() {
      completed++;
    },
    onUserNotifyFailed(ex) {
      Assert.ok(false, `onUserNotifyFailed was called: ${ex}`);
    },
  };
  Observers.notify("datareporting:notify-data-policy:request", request);

  await TestUtils.waitForCondition(
    () => completed == 2,
    "Waiting for each window to complete the request"
  );
  for (let w of [window, win]) {
    Assert.ok(getInfoBar(w), "The window shows the data reporting info bar");
  }

  Observers.notify("datareporting:notify-data-policy:close");
  for (let w of [window, win]) {
    Assert.ok(!getInfoBar(w), "The window closed the data reporting info bar");
  }

  await BrowserTestUtils.closeWindow(win);
});
