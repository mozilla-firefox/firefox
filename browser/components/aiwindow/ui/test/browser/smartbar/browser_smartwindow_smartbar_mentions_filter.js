/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests that the smartbar mention suggestions list filters out tabs that should
 * not be offered as mentions.
 */

"use strict";

let win;

add_setup(async function () {
  win = await BrowserTestUtils.openNewBrowserWindow();
  registerCleanupFunction(() => BrowserTestUtils.closeWindow(win));
});

describe("Smartbar mention suggestions", () => {
  let tabs;

  beforeEach(() => {
    tabs = [];
  });

  afterEach(() => {
    for (const tab of tabs) {
      BrowserTestUtils.removeTab(tab, { skipSessionStore: true });
    }
  });

  describe("from open tabs", () => {
    it("filters out new tab pages", async () => {
      tabs.push(await addLoadedTab("about:newtab"));
      tabs.push(await addLoadedTab("about:home"));
      tabs.push(
        await BrowserTestUtils.openNewForegroundTab(
          win.gBrowser,
          "https://example.com/page"
        )
      );

      const urls = queryMentionUrls();

      Assert.ok(
        urls.includes("https://example.com/page"),
        "A website should be offered as a mention."
      );
      Assert.ok(
        !urls.some(url => url.startsWith("about:newtab")),
        "about:newtab should not be offered as a mention."
      );
      Assert.ok(
        !urls.some(url => url.startsWith("about:home")),
        "about:home should not be offered as a mention."
      );
      Assert.ok(
        !urls.some(url => url.startsWith("about:blank")),
        "about:blank should not be offered as a mention."
      );
    });

    it("filters out chat tabs", async () => {
      tabs.push(
        await BrowserTestUtils.openNewForegroundTab(
          win.gBrowser,
          "https://example.com/page"
        )
      );
      tabs.push(
        await BrowserTestUtils.openNewForegroundTab(
          win.gBrowser,
          "about:aichatcontent"
        )
      );
      // A query or ref should not let an excluded page through.
      tabs.push(
        await BrowserTestUtils.openNewForegroundTab(
          win.gBrowser,
          "about:aichatcontent?foo#bar"
        )
      );

      const urls = queryMentionUrls();

      Assert.ok(
        urls.includes("https://example.com/page"),
        "A website should be offered as a mention."
      );
      Assert.ok(
        !urls.some(url => url.startsWith("about:aichatcontent")),
        "Chat tab should not be offered as a mention."
      );
    });
  });

  describe("from recently closed tabs", () => {
    afterEach(() => {
      while (SessionStore.getClosedTabCountForWindow(win)) {
        SessionStore.forgetClosedTab(win, 0);
      }
    });

    it("filters out excluded pages", async () => {
      await closeTabWithSessionStore("about:aichatcontent");
      await closeTabWithSessionStore("about:newtab");
      await closeTabWithSessionStore("https://example.com/page");

      const closedUrls = new SmartbarMentionsPanelSearch(win)
        .startQuery("")
        .filter(result => result.type === MENTION_TYPE.TAB_RECENTLY_CLOSED)
        .map(result => result.url);

      Assert.ok(
        closedUrls.includes("https://example.com/page"),
        "Recently closed website should be offered as a mention."
      );
      Assert.ok(
        !closedUrls.some(url => url.startsWith("about:aichatcontent")),
        "about:aichatcontent should not be offered as a mention."
      );
      Assert.ok(
        !closedUrls.some(url => url.startsWith("about:newtab")),
        "about:newtab should not be offered as a mention."
      );
    });
  });
});

/**
 * Adds a background tab to the shared window and waits for it to load.
 *
 * @param {string} url
 * @returns {Promise<MozTabbrowserTab>}
 */
async function addLoadedTab(url) {
  const tab = BrowserTestUtils.addTab(win.gBrowser, url);
  await BrowserTestUtils.browserLoaded(tab.linkedBrowser, false, url);
  return tab;
}

/**
 * Opens a tab in the shared window, then closes it so it is kept as a
 * recently closed tab.
 *
 * @param {string} url
 */
async function closeTabWithSessionStore(url) {
  const tab = await BrowserTestUtils.openNewForegroundTab(win.gBrowser, url);
  const recentlyClosed = BrowserTestUtils.waitForSessionStoreUpdate(tab);
  BrowserTestUtils.removeTab(tab);
  await recentlyClosed;
}

/**
 * @returns {string[]} The URLs the shared window's mention search offers for
 *   an empty query.
 */
function queryMentionUrls() {
  return new SmartbarMentionsPanelSearch(win)
    .startQuery("")
    .map(result => result.url);
}
