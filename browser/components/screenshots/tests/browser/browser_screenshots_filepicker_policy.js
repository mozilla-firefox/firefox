/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { EnterprisePolicyTesting, PoliciesPrefTracker } =
  ChromeUtils.importESModule(
    "resource://testing-common/EnterprisePolicyTesting.sys.mjs"
  );

add_setup(async function () {
  // The policy locks prefs, which removing it doesn't undo.
  PoliciesPrefTracker.start();
  await EnterprisePolicyTesting.setupPolicyEngineWithJson({
    policies: {
      AllowFileSelectionDialogs: false,
    },
  });

  // The policy disables Browser:SavePage when a window opens, so do the same
  // here for the window that is already open.
  let savePageCommand = document.getElementById("Browser:SavePage");
  savePageCommand.setAttribute("disabled", "true");

  registerCleanupFunction(async () => {
    savePageCommand.removeAttribute("disabled");
    await EnterprisePolicyTesting.setupPolicyEngineWithJson("");
    EnterprisePolicyTesting.resetRunOnceState();
    PoliciesPrefTracker.stop();
  });
});

add_task(async function test_download_shortcut_with_filepickers_disabled() {
  let publicDownloads = await Downloads.getList(Downloads.PUBLIC);
  let downloadFinishedPromise = new Promise(resolve => {
    publicDownloads.addView({
      onDownloadChanged(download) {
        if (download.succeeded || download.error) {
          publicDownloads.removeView(this);
          resolve(download);
        }
      },
    });
  });

  let savePageCommand = document.getElementById("Browser:SavePage");
  let mainCommandSet = document.getElementById("mainCommandSet");
  let savePageCommandHandled = false;
  let onCommand = () => (savePageCommandHandled = true);
  mainCommandSet.addEventListener("command", onCommand);

  await BrowserTestUtils.withNewTab(
    {
      gBrowser,
      url: TEST_PAGE,
    },
    async browser => {
      let helper = new ScreenshotsHelper(browser);

      helper.triggerUIFromToolbar();
      await helper.waitForOverlay();

      ok(
        !savePageCommand.hasAttribute("disabled"),
        "Browser:SavePage is enabled while screenshots is open"
      );

      savePageCommand.doCommand();
      ok(
        !savePageCommandHandled,
        "Saving the page is still blocked while nothing is selected"
      );

      await helper.dragOverlay(10, 10, 500, 500);

      let screenshotExit = TestUtils.topicObserved("screenshots-exit");

      await SimpleTest.promiseFocus(browser);
      EventUtils.synthesizeKey("s", { accelKey: true });

      let download = await downloadFinishedPromise;
      ok(download.succeeded, "Download should succeed");
      ok(
        !savePageCommandHandled,
        "The shortcut downloaded the screenshot rather than saving the page"
      );

      await publicDownloads.removeFinished();
      await screenshotExit;

      is(
        savePageCommand.getAttribute("disabled"),
        "true",
        "Browser:SavePage is disabled again once screenshots closes"
      );
    }
  );

  mainCommandSet.removeEventListener("command", onCommand);
});
