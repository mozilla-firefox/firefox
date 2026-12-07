/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/
 */

// Test that the drag-drop-addon-installer component installs add-ons and is
// included in about:addons.

async function checkInstallConfirmation(...names) {
  let notificationCount = 0;
  let observer = {
    observe(aSubject) {
      let installInfo = aSubject.wrappedJSObject;
      isnot(
        installInfo.browser,
        null,
        "Notification should have non-null browser"
      );

      is(
        installInfo.installs.length,
        1,
        "Got one AddonInstall instance as expected"
      );

      Assert.deepEqual(
        installInfo.installs[0].installTelemetryInfo,
        { source: "about:addons", method: "drag-and-drop" },
        "Got the expected installTelemetryInfo"
      );

      notificationCount++;
    },
  };
  Services.obs.addObserver(observer, "addon-install-started");

  let results = [];

  let promise = promisePopupNotificationShown("addon-webext-permissions");
  for (let i = 0; i < names.length; i++) {
    let panel = await promise;
    let name = panel.getAttribute("name");
    results.push(name);

    info(`Saw install for ${name}`);
    if (results.length < names.length) {
      info(
        `Waiting for installs for ${names.filter(n => !results.includes(n))}`
      );

      promise = promisePopupNotificationShown("addon-webext-permissions");
    }
    panel.secondaryButton.click();
  }

  Assert.deepEqual(results.sort(), names.sort(), "Got expected installs");

  is(
    notificationCount,
    names.length,
    `Saw ${names.length} addon-install-started notification`
  );
  Services.obs.removeObserver(observer, "addon-install-started");
}

// The drag-drop-addon-installer has no box and listens on the window. The
// plain-text heading is used as a link would start its own drag and replace
// the test's data.
function getDragTarget(win) {
  return win.document.querySelector("h1.header-name");
}

function withTestPage(fn) {
  return BrowserTestUtils.withNewTab(
    { url: "about:addons", gBrowser },
    async browser => {
      let win = browser.contentWindow;
      await win.promiseInitialized;
      // The heading is empty, so has no box, until Fluent translates it.
      await win.document.l10n.translateElements([getDragTarget(win)]);
      await fn(browser);
    }
  );
}

async function simulateDragAndDrop(win, dragData) {
  const target = getDragTarget(win);

  // Allow the simulated drag to start from target. Users would have started the
  // drag from their file manager or similar.
  target.draggable = true;

  try {
    const effect = EventUtils.synthesizeDrop(
      target,
      target,
      dragData,
      "move",
      win
    );
    is(effect, "move", "Drag should be accepted");
  } finally {
    target.removeAttribute("draggable");
  }
}

// Simulates dropping a URL onto the manager
add_task(async function test_drop_url() {
  for (let fileType of ["xpi", "zip"]) {
    await withTestPage(async browser => {
      const url = TESTROOT + `addons/browser_dragdrop1.${fileType}`;
      const promise = checkInstallConfirmation("Drag Drop test 1");

      await simulateDragAndDrop(browser.contentWindow, [
        [{ type: "text/x-moz-url", data: url }],
      ]);

      await promise;
    });
  }
});

// Simulates dropping a file onto the manager
add_task(async function test_drop_file() {
  for (let fileType of ["xpi", "zip"]) {
    await withTestPage(async browser => {
      let fileurl = get_addon_file_url(`browser_dragdrop1.${fileType}`);
      let promise = checkInstallConfirmation("Drag Drop test 1");

      // A file dragged from the OS is an application/x-moz-file item, which
      // DataTransfer.types lists as "Files", along with its file: URL as
      // text/x-moz-url, which DataTransfer only exposes to chrome documents.
      await simulateDragAndDrop(browser.contentWindow, [
        [
          { type: "application/x-moz-file", data: fileurl.file },
          { type: "text/x-moz-url", data: fileurl.spec },
        ],
      ]);

      await promise;
    });
  }
});

// Simulates dropping two urls onto the manager
add_task(async function test_drop_multiple_urls() {
  await withTestPage(async browser => {
    let url1 = TESTROOT + "addons/browser_dragdrop1.xpi";
    let url2 = TESTROOT2 + "addons/browser_dragdrop2.zip";
    let promise = checkInstallConfirmation(
      "Drag Drop test 1",
      "Drag Drop test 2"
    );

    await simulateDragAndDrop(browser.contentWindow, [
      [{ type: "text/x-moz-url", data: url1 }],
      [{ type: "text/x-moz-url", data: url2 }],
    ]);

    await promise;
  });
});

// Simulates dropping two files onto the manager
add_task(async function test_drop_multiple_files() {
  await withTestPage(async browser => {
    let fileurl1 = get_addon_file_url("browser_dragdrop1.zip");
    let fileurl2 = get_addon_file_url("browser_dragdrop2.xpi");
    let promise = checkInstallConfirmation(
      "Drag Drop test 1",
      "Drag Drop test 2"
    );

    await simulateDragAndDrop(browser.contentWindow, [
      [
        { type: "application/x-moz-file", data: fileurl1.file },
        { type: "text/x-moz-url", data: fileurl1.spec },
      ],
      [
        { type: "application/x-moz-file", data: fileurl2.file },
        { type: "text/x-moz-url", data: fileurl2.spec },
      ],
    ]);

    await promise;
  });
});

// Simulates dropping a file and a url onto the manager (weird, but should still work)
add_task(async function test_drop_file_and_url() {
  await withTestPage(async browser => {
    let url = TESTROOT + "addons/browser_dragdrop1.xpi";
    let fileurl = get_addon_file_url("browser_dragdrop2.zip");
    let promise = checkInstallConfirmation(
      "Drag Drop test 1",
      "Drag Drop test 2"
    );

    await simulateDragAndDrop(browser.contentWindow, [
      [{ type: "text/x-moz-url", data: url }],
      [
        { type: "application/x-moz-file", data: fileurl.file },
        { type: "text/x-moz-url", data: fileurl.spec },
      ],
    ]);

    await promise;
  });
});

// Test that drag-and-drop of an incompatible addon generates
// an error.
add_task(async function test_drop_incompat_file() {
  await withTestPage(async browser => {
    let url = `${TESTROOT}/addons/browser_dragdrop_incompat.xpi`;

    // The panel may already be open with the download progress notification,
    // in which case the failure notification replaces it in place, which fires
    // PanelUpdated but no popupshown.
    let { panel } = PopupNotifications;
    let panelUpdated = BrowserTestUtils.waitForEvent(
      panel,
      "PanelUpdated",
      false,
      e => e.detail.includes("addon-install-failed")
    );
    await simulateDragAndDrop(browser.contentWindow, [
      [{ type: "text/x-moz-url", data: url }],
    ]);

    await panelUpdated;
    // PanelUpdated can fire while the panel is still opening, and its button
    // can't be clicked before the panel is open.
    await BrowserTestUtils.waitForPopupEvent(panel, "shown");
    let notification = panel.firstElementChild;
    is(
      notification.getAttribute("popupid"),
      "addon-install-failed",
      "Got addon-install-failed popup"
    );
    notification.button.click();
  });
});
