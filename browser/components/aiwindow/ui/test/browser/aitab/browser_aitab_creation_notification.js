/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * The infobar a tab shows while a Smart Page it asked for is created, and once
 * the page is ready to open or could not be created.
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
  const button = getButton(notification, l10nId);
  await waitForAttribute(
    button,
    "disabled",
    () => !button.disabled,
    "The infobar button accepts clicks"
  );
  button.click();
}

describe("AITabCreationNotification", () => {
  usePrefs([["browser.smartwindow.aitab.enabled", true]]);
  useTelemetry();
  const tabs = useTabs();
  let gTab;
  let gNotification;

  beforeEach(async () => {
    gTab = await tabs.open(TEST_URL);
    gNotification = new AITabCreationNotification(gTab);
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
      const newTab = tabs.track(await opened);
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

  describe("once the page could not be created", () => {
    beforeEach(async () => {
      await gNotification.showCreating({ onStop() {} });
      await gNotification.showFailed();
    });

    it("replaces the creating bar with a dismissable warning bar", async () => {
      Assert.ok(
        !getNotification(gTab, "aitab-creating"),
        "The creating bar is gone"
      );
      const bar = getNotification(gTab, "aitab-failed");
      Assert.ok(bar, "The tab shows the failed bar");
      Assert.equal(bar.getAttribute("type"), "warning", "It is a warning bar");
      Assert.equal(
        bar.dataset.l10nId,
        "smartwindow-aitab-failed-notification",
        "It says the page could not be created"
      );
      Assert.ok(bar.heading, "It has a heading");
      Assert.ok(bar.message, "It has a message");
      Assert.ok(bar.dismissable, "It can be dismissed");
      await waitForAttribute(
        bar,
        "role",
        () => bar.getAttribute("role") === "alert",
        "The bar is announced"
      );
    });

    it("closes when Dismiss is clicked", async () => {
      await clickButton(
        getNotification(gTab, "aitab-failed"),
        "smartwindow-aitab-failed-notification-dismiss"
      );
      Assert.ok(!getNotification(gTab, "aitab-failed"), "The bar closes");
    });

    it("stays when the tab navigates", async () => {
      await navigate(gTab, OTHER_URL);
      Assert.ok(getNotification(gTab, "aitab-failed"), "The bar stays");
    });

    it("closes when the tab asks for another page", async () => {
      const next = new AITabCreationNotification(gTab);
      await next.showCreating({ onStop() {} });
      Assert.ok(!getNotification(gTab, "aitab-failed"), "The bar closes");
      Assert.ok(
        getNotification(gTab, "aitab-creating"),
        "The tab shows the creating bar"
      );
    });

    it("closes every failed bar when the tab asks for another page", async () => {
      const other = new AITabCreationNotification(gTab);
      await other.showFailed();
      const next = new AITabCreationNotification(gTab);
      await next.showCreating({ onStop() {} });
      Assert.ok(
        !getNotification(gTab, "aitab-failed"),
        "No failed bar is left"
      );
    });
  });

  describe("once the model declined to make the page", () => {
    beforeEach(async () => {
      await gNotification.showCreating({ onStop() {} });
      await gNotification.showDeclined(2);
    });

    it("replaces the creating bar with a dismissable warning bar", () => {
      Assert.ok(
        !getNotification(gTab, "aitab-creating"),
        "The creating bar is gone"
      );
      const bar = getNotification(gTab, "aitab-failed");
      Assert.equal(bar.getAttribute("type"), "warning", "It is a warning bar");
      Assert.equal(
        bar.dataset.l10nId,
        "smartwindow-aitab-declined-notification",
        "It says the pages can't be used"
      );
      Assert.ok(bar.heading, "It has a heading");
      Assert.ok(bar.message, "It has a message");
      Assert.ok(bar.dismissable, "It can be dismissed");
    });

    it("closes when the tab asks for another page", async () => {
      const next = new AITabCreationNotification(gTab);
      await next.showCreating({ onStop() {} });
      Assert.ok(!getNotification(gTab, "aitab-failed"), "The bar closes");
    });
  });

  describe("once the tab is closed", () => {
    let gSelectedTab;

    beforeEach(async () => {
      await gNotification.showCreating({ onStop() {} });
      BrowserTestUtils.removeTab(gTab, { skipSessionStore: true });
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

    it("shows no failed bar on the selected tab", async () => {
      await gNotification.showFailed();
      Assert.ok(
        !getNotification(gSelectedTab, "aitab-failed"),
        "The selected tab shows no failed bar"
      );
    });
  });
});
