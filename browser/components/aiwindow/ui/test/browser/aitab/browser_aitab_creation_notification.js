/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * The infobar a tab shows while a Smart Page it asked for is created, and once
 * the page is ready to open.
 */

"use strict";

const { AITabCreationNotification } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AITabCreationNotification.sys.mjs"
);

const TEST_URL = "https://example.com/";
const OTHER_URL = "https://example.org/";
const VIEWER_URL = "about:smartpage?page=lisbon_hotels";

function getNotification(tab, value) {
  return gBrowser
    .getNotificationBox(tab.linkedBrowser)
    .getNotificationWithValue(value);
}

function getButton(notification, l10nId) {
  return notification.buttonContainer.querySelector(
    `moz-button[data-l10n-id="${l10nId}"]`
  );
}

async function navigate(tab, url) {
  BrowserTestUtils.startLoadingURIString(tab.linkedBrowser, url);
  await BrowserTestUtils.browserLoaded(tab.linkedBrowser, false, url);
}

async function clickButton(notification, l10nId) {
  await TestUtils.waitForCondition(
    () => !notification._clickjackingDelayActive,
    "Wait for the infobar buttons to accept clicks"
  );
  getButton(notification, l10nId).click();
}

describe("AITabCreationNotification", () => {
  let gTab;
  let gNotification;

  beforeEach(async () => {
    await SpecialPowers.pushPrefEnv({
      set: [["browser.smartwindow.aitab.enabled", true]],
    });
    Services.fog.testResetFOG();
    gTab = await BrowserTestUtils.openNewForegroundTab(gBrowser, TEST_URL);
    gNotification = new AITabCreationNotification(gTab);
  });

  afterEach(async () => {
    while (gBrowser.tabs.length > 1) {
      BrowserTestUtils.removeTab(gBrowser.tabs.at(-1));
    }
    await SpecialPowers.popPrefEnv();
  });

  describe("while the page is created", () => {
    let gStopCount;

    beforeEach(async () => {
      gStopCount = 0;
      await gNotification.showCreating({ onStop: () => gStopCount++ });
    });

    it("shows a dismissable info bar with a Stop button", () => {
      const bar = getNotification(gTab, "aitab-creating");
      Assert.ok(bar, "The tab shows the creating bar");
      Assert.equal(bar.getAttribute("type"), "info", "It is an info bar");
      Assert.equal(
        bar.messageL10nId,
        "smartwindow-aitab-creating-notification",
        "It says the page is being created"
      );
      Assert.ok(bar.dismissable, "It can be dismissed");
      Assert.ok(
        getButton(bar, "smartwindow-aitab-creating-notification-stop"),
        "It offers to stop"
      );
    });

    it("stops creation and closes when Stop is clicked", async () => {
      const bar = getNotification(gTab, "aitab-creating");
      await clickButton(bar, "smartwindow-aitab-creating-notification-stop");
      Assert.equal(gStopCount, 1, "Stop stops creation");
      Assert.ok(!getNotification(gTab, "aitab-creating"), "The bar closes");
    });

    it("keeps creating when the bar is dismissed", async () => {
      getNotification(gTab, "aitab-creating").dismiss();
      Assert.ok(!getNotification(gTab, "aitab-creating"), "The bar closes");
      Assert.equal(gStopCount, 0, "Dismissing does not stop creation");
    });

    it("closes when asked to", () => {
      gNotification.close();
      Assert.ok(!getNotification(gTab, "aitab-creating"), "The bar closes");
      Assert.equal(gStopCount, 0, "Closing does not report a stop");
    });

    it("stays when the tab navigates", async () => {
      await navigate(gTab, OTHER_URL);
      Assert.ok(getNotification(gTab, "aitab-creating"), "The bar stays");
      Assert.equal(gStopCount, 0, "Navigating does not stop creation");
    });
  });

  describe("once the page is ready", () => {
    beforeEach(async () => {
      await gNotification.showCreating({ onStop() {} });
      await gNotification.showReady({
        title: "Lisbon hotels",
        viewerURL: VIEWER_URL,
      });
    });

    it("replaces the creating bar with a success bar naming the page", () => {
      Assert.ok(
        !getNotification(gTab, "aitab-creating"),
        "The creating bar is gone"
      );
      const bar = getNotification(gTab, "aitab-ready");
      Assert.ok(bar, "The tab shows the ready bar");
      Assert.equal(bar.getAttribute("type"), "success", "It is a success bar");
      Assert.equal(
        bar.messageL10nId,
        "smartwindow-aitab-ready-notification",
        "It says the page is ready"
      );
      Assert.deepEqual(
        bar.messageL10nArgs,
        { title: "Lisbon hotels" },
        "It names the page"
      );
      Assert.ok(!bar.dismissable, "It cannot be dismissed");
    });

    it("stays when the tab navigates", async () => {
      await navigate(gTab, OTHER_URL);
      Assert.ok(getNotification(gTab, "aitab-ready"), "The bar stays");
    });

    it("opens the page in this tab", async () => {
      const loaded = BrowserTestUtils.browserLoaded(
        gTab.linkedBrowser,
        false,
        VIEWER_URL
      );
      await clickButton(
        getNotification(gTab, "aitab-ready"),
        "smartwindow-aitab-ready-notification-open-current"
      );
      await loaded;
      Assert.equal(gBrowser.selectedTab, gTab, "The tab stays selected");
      Assert.ok(!getNotification(gTab, "aitab-ready"), "The bar closes");
      Assert.deepEqual(
        Glean.smartWindow.aitabOpen.testGetValue().map(event => event.extra),
        [{ open_target: "current", card_state: "notification" }],
        "The open is recorded"
      );
    });

    it("opens the page in a selected new tab next to this one", async () => {
      const opened = BrowserTestUtils.waitForNewTab(gBrowser, VIEWER_URL, true);
      await clickButton(
        getNotification(gTab, "aitab-ready"),
        "smartwindow-aitab-ready-notification-open-new"
      );
      const newTab = await opened;
      Assert.equal(gBrowser.selectedTab, newTab, "The new tab is selected");
      Assert.equal(
        gBrowser.tabs.indexOf(newTab),
        gBrowser.tabs.indexOf(gTab) + 1,
        "The new tab opens next to the tab"
      );
      Assert.equal(
        gTab.linkedBrowser.currentURI.spec,
        TEST_URL,
        "The tab keeps its page"
      );
      Assert.ok(!getNotification(gTab, "aitab-ready"), "The bar closes");
      Assert.deepEqual(
        Glean.smartWindow.aitabOpen.testGetValue().map(event => event.extra),
        [{ open_target: "new", card_state: "notification" }],
        "The open is recorded"
      );
    });
  });

  describe("once the tab is closed", () => {
    let gSelectedTab;

    beforeEach(async () => {
      await gNotification.showCreating({ onStop() {} });
      BrowserTestUtils.removeTab(gTab);
      gSelectedTab = gBrowser.selectedTab;
    });

    it("shows no creating bar on the selected tab", async () => {
      await gNotification.showCreating({ onStop() {} });
      Assert.ok(
        !getNotification(gSelectedTab, "aitab-creating"),
        "The selected tab shows no creating bar"
      );
    });

    it("shows no ready bar on the selected tab", async () => {
      await gNotification.showReady({
        title: "Lisbon hotels",
        viewerURL: VIEWER_URL,
      });
      Assert.ok(
        !getNotification(gSelectedTab, "aitab-ready"),
        "The selected tab shows no ready bar"
      );
    });
  });
});
