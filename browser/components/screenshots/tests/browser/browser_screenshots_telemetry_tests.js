/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const STARTED_AND_CANCELED_EVENTS = [
  { event: "startedToolbarButton" },
  { event: "canceledToolbarButton" },
  { event: "startedShortcut" },
  { event: "canceledShortcut" },
  { event: "startedContextMenu" },
  { event: "canceledContextMenu" },
  { event: "startedQuickActions" },
  { event: "canceledQuickActions" },
];

const STARTED_RETRY_EVENTS = [
  { event: "startedToolbarButton" },
  { event: "selectedVisible" },
  { event: "startedPreviewRetry" },
];

const CANCEL_EVENTS = [
  { event: "startedToolbarButton", count: 2 },
  { event: "selectedFullPage" },
  { event: "canceledPreviewCancel" },
  { event: "canceledOverlayCancel" },
];

const COPY_EVENTS = [
  { event: "startedToolbarButton", count: 2 },
  { event: "selectedVisible" },
  { event: "copyPreviewCopy" },
  { event: "copyOverlayCopy" },
  { event: "selectedRegionSelection" },
];

const CONTENT_EVENTS = [
  { event: "selectedRegionSelection", count: 2 },
  { event: "startedToolbarButton" },
  { event: "startedOverlayRetry" },
  { event: "selectedElement" },
  {
    event: "copyOverlayCopy",
    extra: {
      element: "1",
      region: "1",
      move: "1",
      resize: "1",
      fullpage: "0",
      visible: "0",
    },
  },
];

const EXTRA_EVENTS = [
  { event: "startedToolbarButton" },
  { event: "selectedVisible" },
  { event: "startedPreviewRetry" },
  { event: "selectedFullPage" },
  {
    event: "copyPreviewCopy",
    extra: {
      element: "0",
      region: "0",
      move: "0",
      resize: "0",
      fullpage: "1",
      visible: "1",
    },
  },
];

add_task(async function test_started_and_canceled_events() {
  Services.fog.testResetFOG();
  await SpecialPowers.pushPrefEnv({
    set: [["browser.urlbar.secondaryActions.featureGate", true]],
  });

  await BrowserTestUtils.withNewTab(
    {
      gBrowser,
      url: SHORT_TEST_PAGE,
    },
    async browser => {
      await clearAllTelemetryEvents();
      let helper = new ScreenshotsHelper(browser);
      let screenshotExit;

      info("Open screenshots via toolbar button");
      helper.triggerUIFromToolbar();
      await helper.waitForOverlay();

      screenshotExit = TestUtils.topicObserved("screenshots-exit");
      info("Close screenshots via toolbar button");
      helper.triggerUIFromToolbar();
      await helper.waitForOverlayClosed();
      await screenshotExit;

      info("Open screenshots via keyboard shortcut");
      EventUtils.synthesizeKey("s", { shiftKey: true, accelKey: true });
      await helper.waitForOverlay();

      screenshotExit = TestUtils.topicObserved("screenshots-exit");
      info("Close screenshots via keyboard shortcut");
      EventUtils.synthesizeKey("s", { shiftKey: true, accelKey: true });
      await helper.waitForOverlayClosed();
      await screenshotExit;

      info("Open screenshots via context menu");
      let contextMenu = document.getElementById("contentAreaContextMenu");
      let popupShownPromise = BrowserTestUtils.waitForEvent(
        contextMenu,
        "popupshown"
      );
      await BrowserTestUtils.synthesizeMouseAtPoint(
        50,
        50,
        {
          type: "contextmenu",
          button: 2,
        },
        browser
      );
      await popupShownPromise;

      contextMenu.activateItem(
        contextMenu.querySelector("#context-take-screenshot")
      );
      await helper.waitForOverlay();

      popupShownPromise = BrowserTestUtils.waitForEvent(
        contextMenu,
        "popupshown"
      );
      await BrowserTestUtils.synthesizeMouseAtPoint(
        50,
        50,
        {
          type: "contextmenu",
          button: 2,
        },
        browser
      );
      await popupShownPromise;

      screenshotExit = TestUtils.topicObserved("screenshots-exit");
      info("Close screenshots via context menu");
      contextMenu.activateItem(
        contextMenu.querySelector("#context-take-screenshot")
      );
      await helper.waitForOverlayClosed();
      await screenshotExit;

      info("Open screenshots via quickactions");
      await UrlbarTestUtils.promiseAutocompleteResultPopup({
        window,
        value: "screenshot",
        waitForFocus: SimpleTest.waitForFocus,
      });

      EventUtils.synthesizeKey("KEY_Tab", {}, window);
      EventUtils.synthesizeKey("KEY_Enter", {}, window);
      await helper.waitForOverlay();

      await UrlbarTestUtils.promiseAutocompleteResultPopup({
        window,
        value: "screenshot",
        waitForFocus: SimpleTest.waitForFocus,
      });

      info("Close screenshots via quickactions");
      screenshotExit = TestUtils.topicObserved("screenshots-exit");
      EventUtils.synthesizeKey("KEY_Tab", {}, window);
      EventUtils.synthesizeKey("KEY_Enter", {}, window);
      await helper.waitForOverlayClosed();
      await screenshotExit;

      await assertScreenshotsEvents(STARTED_AND_CANCELED_EVENTS);
    }
  );
});

add_task(async function test_started_retry() {
  Services.fog.testResetFOG();
  await BrowserTestUtils.withNewTab(
    {
      gBrowser,
      url: TEST_PAGE,
    },
    async browser => {
      await clearAllTelemetryEvents();
      let helper = new ScreenshotsHelper(browser);

      helper.triggerUIFromToolbar();
      await helper.waitForOverlay();

      let panel = await helper.waitForPanel();

      let screenshotReady = TestUtils.topicObserved(
        "screenshots-preview-ready"
      );

      // click the visible page button in panel
      let visiblePageButton = panel
        .querySelector("screenshots-buttons")
        .shadowRoot.querySelector("#visible-page");
      visiblePageButton.click();
      await screenshotReady;

      let retryButton = helper.getDialogButton("retry");
      ok(retryButton, "Got the retry button");
      retryButton.click();

      await helper.waitForOverlay();

      await assertScreenshotsEvents(STARTED_RETRY_EVENTS);
    }
  );
});

add_task(async function test_canceled() {
  Services.fog.testResetFOG();
  await BrowserTestUtils.withNewTab(
    {
      gBrowser,
      url: TEST_PAGE,
    },
    async browser => {
      await clearAllTelemetryEvents();
      let helper = new ScreenshotsHelper(browser);

      helper.triggerUIFromToolbar();
      await helper.waitForOverlay();

      let panel = await helper.waitForPanel();

      let screenshotReady = TestUtils.topicObserved(
        "screenshots-preview-ready"
      );

      // click the full page button in panel
      let fullPageButton = panel
        .querySelector("screenshots-buttons")
        .shadowRoot.querySelector("#full-page");
      fullPageButton.click();
      await screenshotReady;

      let cancelButton = helper.getDialogButton("cancel");
      ok(cancelButton, "Got the cancel button");

      let screenshotExit = TestUtils.topicObserved("screenshots-exit");
      cancelButton.click();

      await helper.waitForOverlayClosed();
      await screenshotExit;

      helper.triggerUIFromToolbar();
      await helper.waitForOverlay();

      screenshotExit = TestUtils.topicObserved("screenshots-exit");
      await helper.clickPreviewCancelButton();

      await helper.waitForOverlayClosed();
      await screenshotExit;

      await assertScreenshotsEvents(CANCEL_EVENTS);
    }
  );
});

add_task(async function test_copy() {
  Services.fog.testResetFOG();
  await BrowserTestUtils.withNewTab(
    {
      gBrowser,
      url: TEST_PAGE,
    },
    async browser => {
      await clearAllTelemetryEvents();
      let helper = new ScreenshotsHelper(browser);
      let contentInfo = await helper.getContentDimensions();
      ok(contentInfo, "Got dimensions back from the content");
      let devicePixelRatio = await getContentDevicePixelRatio(browser);

      let expectedWidth = Math.floor(
        devicePixelRatio * contentInfo.clientWidth
      );
      let expectedHeight = Math.floor(
        devicePixelRatio * contentInfo.clientHeight
      );

      helper.triggerUIFromToolbar();
      info("waiting for overlay");
      await helper.waitForOverlay();

      info("waiting for panel");
      let panel = await helper.waitForPanel();

      let screenshotReady = TestUtils.topicObserved(
        "screenshots-preview-ready"
      );

      // click the visible page button in panel
      let visiblePageButton = panel
        .querySelector("screenshots-buttons")
        .shadowRoot.querySelector("#visible-page");
      visiblePageButton.click();
      info("clicked visible page, waiting for screenshots-preview-ready");
      await screenshotReady;

      let copyButton = helper.getDialogButton("copy");

      let screenshotExit = TestUtils.topicObserved("screenshots-exit");
      let clipboardChanged = helper.waitForRawClipboardChange(
        expectedWidth,
        expectedHeight
      );

      // click copy button on dialog box
      info("clicking the copy button");
      copyButton.click();

      info("Waiting for clipboard change");
      await clipboardChanged;
      info("waiting for screenshot exit");
      await screenshotExit;

      helper.triggerUIFromToolbar();
      info("waiting for overlay again");
      await helper.waitForOverlay();

      await helper.dragOverlay(50, 50, 300, 300);

      clipboardChanged = helper.waitForRawClipboardChange(
        devicePixelRatio * 250,
        devicePixelRatio * 250
      );

      screenshotExit = TestUtils.topicObserved("screenshots-exit");
      await helper.clickCopyButton();

      info("Waiting for clipboard change");
      await clipboardChanged;
      info("Waiting for exit again");
      await screenshotExit;

      info("Waiting for assertScreenshotsEvents");
      await assertScreenshotsEvents(COPY_EVENTS);
    }
  );
});

add_task(async function test_content_events() {
  Services.fog.testResetFOG();
  await BrowserTestUtils.withNewTab(
    {
      gBrowser,
      url: TEST_PAGE,
    },
    async browser => {
      await clearAllTelemetryEvents();
      let helper = new ScreenshotsHelper(browser);

      helper.triggerUIFromToolbar();
      await helper.waitForOverlay();

      await helper.dragOverlay(50, 50, 300, 300);

      await helper.dragOverlay(300, 300, 333, 333, "selected");

      await helper.dragOverlay(150, 150, 200, 200, "selected");

      mouse.click(11, 11);
      await helper.assertStateChange("crosshairs");

      await helper.clickTestPageElement();

      let screenshotExit = TestUtils.topicObserved("screenshots-exit");

      await helper.clickCopyButton();

      info("Waiting for exit");
      await screenshotExit;

      await assertScreenshotsEvents(CONTENT_EVENTS);
    }
  );
});

add_task(async function test_extra_telemetry() {
  Services.fog.testResetFOG();
  await BrowserTestUtils.withNewTab(
    {
      gBrowser,
      url: TEST_PAGE,
    },
    async browser => {
      await clearAllTelemetryEvents();
      let helper = new ScreenshotsHelper(browser);
      let contentInfo = await helper.getContentDimensions();
      ok(contentInfo, "Got dimensions back from the content");

      helper.triggerUIFromToolbar();
      info("waiting for overlay");
      await helper.waitForOverlay();

      info("waiting for panel");
      let panel = await helper.waitForPanel();

      let screenshotReady = TestUtils.topicObserved(
        "screenshots-preview-ready"
      );

      // click the visible page button in panel
      let visiblePageButton = panel
        .querySelector("screenshots-buttons")
        .shadowRoot.querySelector("#visible-page");
      visiblePageButton.click();
      info("clicked visible page, waiting for screenshots-preview-ready");
      await screenshotReady;

      let retryButton = helper.getDialogButton("retry");
      retryButton.click();

      await helper.waitForOverlay();

      info("waiting for panel");
      panel = await helper.waitForPanel();

      screenshotReady = TestUtils.topicObserved("screenshots-preview-ready");

      // click the full page button in panel
      let fullPageButton = panel
        .querySelector("screenshots-buttons")
        .shadowRoot.querySelector("#full-page");
      fullPageButton.click();
      await screenshotReady;

      let screenshotExit = TestUtils.topicObserved("screenshots-exit");

      let copyButton = helper.getDialogButton("copy");
      retryButton.click();
      // click copy button on dialog box
      info("clicking the copy button");
      copyButton.click();

      info("waiting for screenshot exit");
      await screenshotExit;

      info("Waiting for assertScreenshotsEvents");
      await assertScreenshotsEvents(EXTRA_EVENTS);
    }
  );
});
