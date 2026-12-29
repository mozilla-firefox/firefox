/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * The infobar a window shows while a Smart Page is created, and once the page
 * is ready to open or could not be created.
 */

"use strict";

const { AITabCreationNotification } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/AITabCreationNotification.sys.mjs"
);

const TEST_URL = "https://example.com/";
const OTHER_URL = "https://example.org/";
const VIEWER_URL = "about:smartpage?page=lisbon_hotels";

async function navigate(tab, url) {
  BrowserTestUtils.startLoadingURIString(tab.linkedBrowser, url);
  await BrowserTestUtils.browserLoaded(tab.linkedBrowser, false, url);
}

describe("AITabCreationNotification", () => {
  usePrefs([["browser.smartwindow.aitab.enabled", true]]);
  useTelemetry();
  const tabs = useTabs();
  let gTab;
  let gNotification;

  beforeEach(async () => {
    gTab = await tabs.open(TEST_URL);
    gNotification = new AITabCreationNotification(window);
  });

  afterEach(() => {
    window.gNotificationBox.removeAllNotifications(true);
  });

  describe("while the page is created", () => {
    let gStopCount;

    beforeEach(async () => {
      gStopCount = 0;
      await gNotification.showCreating({ onStop: () => gStopCount++ });
    });

    it("shows a dismissable info bar with a Stop button", () => {
      const bar = getAITabNotification(window, "aitab-creating");
      Assert.ok(bar, "The window shows the creating bar");
      Assert.equal(bar.getAttribute("type"), "info", "It is an info bar");
      Assert.equal(
        bar.messageL10nId,
        "smartwindow-aitab-creating-notification",
        "It says the page is being created"
      );
      Assert.ok(bar.dismissable, "It can be dismissed");
      Assert.ok(
        bar.buttonContainer.querySelector(
          'moz-button[data-l10n-id="smartwindow-aitab-creating-notification-stop"]'
        ),
        "It offers to stop"
      );
    });

    it("stops creation and closes when Stop is clicked", async () => {
      const bar = getAITabNotification(window, "aitab-creating");
      await clickNotificationButton(
        bar,
        "smartwindow-aitab-creating-notification-stop"
      );
      Assert.equal(gStopCount, 1, "Stop stops creation");
      Assert.ok(
        !getAITabNotification(window, "aitab-creating"),
        "The bar closes"
      );
    });

    it("keeps creating when the bar is dismissed", async () => {
      getAITabNotification(window, "aitab-creating").dismiss();
      Assert.ok(
        !getAITabNotification(window, "aitab-creating"),
        "The bar closes"
      );
      Assert.equal(gStopCount, 0, "Dismissing does not stop creation");
    });

    it("stays when the tab navigates", async () => {
      await navigate(gTab, OTHER_URL);
      Assert.ok(
        getAITabNotification(window, "aitab-creating"),
        "The bar stays"
      );
      Assert.equal(gStopCount, 0, "Navigating does not stop creation");
    });

    it("stays visible when another tab is selected", async () => {
      await tabs.open(OTHER_URL);

      Assert.ok(
        BrowserTestUtils.isVisible(
          getAITabNotification(window, "aitab-creating")
        ),
        "The other tab shows the bar too"
      );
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
        !getAITabNotification(window, "aitab-creating"),
        "The creating bar is gone"
      );
      const bar = getAITabNotification(window, "aitab-ready");
      Assert.ok(bar, "The window shows the ready bar");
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
      Assert.ok(bar.dismissable, "It can be dismissed");
    });

    it("closes without opening the page when dismissed", () => {
      const tabCount = gBrowser.tabs.length;

      getAITabNotification(window, "aitab-ready").dismiss();

      Assert.ok(!getAITabNotification(window, "aitab-ready"), "The bar closes");
      Assert.equal(gBrowser.tabs.length, tabCount, "No tab opens");
      Assert.equal(
        gTab.linkedBrowser.currentURI.spec,
        TEST_URL,
        "The tab keeps its page"
      );
    });

    it("stays when the tab navigates", async () => {
      await navigate(gTab, OTHER_URL);
      Assert.ok(getAITabNotification(window, "aitab-ready"), "The bar stays");
    });

    it("opens the page in this tab", async () => {
      const loaded = BrowserTestUtils.browserLoaded(
        gTab.linkedBrowser,
        false,
        VIEWER_URL
      );
      await clickNotificationButton(
        getAITabNotification(window, "aitab-ready"),
        "smartwindow-aitab-ready-notification-open-current"
      );
      await loaded;
      Assert.equal(gBrowser.selectedTab, gTab, "The tab stays selected");
      Assert.ok(!getAITabNotification(window, "aitab-ready"), "The bar closes");
      Assert.deepEqual(
        Glean.smartWindow.aitabOpen.testGetValue().map(event => event.extra),
        [{ open_target: "current", card_state: "notification" }],
        "The open is recorded"
      );
    });

    it("opens the page in the tab selected now, not the one it was asked from", async () => {
      const otherTab = await tabs.open(OTHER_URL);
      const loaded = BrowserTestUtils.browserLoaded(
        otherTab.linkedBrowser,
        false,
        VIEWER_URL
      );

      await clickNotificationButton(
        getAITabNotification(window, "aitab-ready"),
        "smartwindow-aitab-ready-notification-open-current"
      );
      await loaded;

      Assert.equal(gBrowser.selectedTab, otherTab, "The tab stays selected");
      Assert.equal(
        gTab.linkedBrowser.currentURI.spec,
        TEST_URL,
        "The first tab keeps its page"
      );
    });

    it("opens the page in a selected new tab next to this one", async () => {
      const opened = BrowserTestUtils.waitForNewTab(gBrowser, VIEWER_URL, true);
      await clickNotificationButton(
        getAITabNotification(window, "aitab-ready"),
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
      Assert.ok(!getAITabNotification(window, "aitab-ready"), "The bar closes");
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
        !getAITabNotification(window, "aitab-creating"),
        "The creating bar is gone"
      );
      const bar = getAITabNotification(window, "aitab-failed");
      Assert.ok(bar, "The window shows the failed bar");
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
      await clickNotificationButton(
        getAITabNotification(window, "aitab-failed"),
        "smartwindow-aitab-failed-notification-dismiss"
      );
      Assert.ok(
        !getAITabNotification(window, "aitab-failed"),
        "The bar closes"
      );
    });

    it("stays when the tab navigates", async () => {
      await navigate(gTab, OTHER_URL);
      Assert.ok(getAITabNotification(window, "aitab-failed"), "The bar stays");
    });

    it("closes when the window asks for another page", async () => {
      const next = new AITabCreationNotification(window);
      await next.showCreating({ onStop() {} });
      Assert.ok(
        !getAITabNotification(window, "aitab-failed"),
        "The bar closes"
      );
      Assert.ok(
        getAITabNotification(window, "aitab-creating"),
        "The window shows the creating bar"
      );
    });

    it("closes every failed bar when the window asks for another page", async () => {
      const other = new AITabCreationNotification(window);
      await other.showFailed();
      const next = new AITabCreationNotification(window);
      await next.showCreating({ onStop() {} });
      Assert.ok(
        !getAITabNotification(window, "aitab-failed"),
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
        !getAITabNotification(window, "aitab-creating"),
        "The creating bar is gone"
      );
      const bar = getAITabNotification(window, "aitab-failed");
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

    it("closes when the window asks for another page", async () => {
      const next = new AITabCreationNotification(window);
      await next.showCreating({ onStop() {} });
      Assert.ok(
        !getAITabNotification(window, "aitab-failed"),
        "The bar closes"
      );
    });
  });

  it("shows the ready bar after the tab is closed", async () => {
    await gNotification.showCreating({ onStop() {} });

    BrowserTestUtils.removeTab(gTab, { skipSessionStore: true });
    await gNotification.showReady({
      title: "Lisbon hotels",
      viewerURL: VIEWER_URL,
    });

    Assert.ok(
      getAITabNotification(window, "aitab-ready"),
      "The window shows the ready bar"
    );
  });
});
