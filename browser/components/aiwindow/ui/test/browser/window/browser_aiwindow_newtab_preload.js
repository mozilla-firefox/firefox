/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("Switching a Classic window with new tab preloading to Smart", () => {
  // The shared head turns preloading off for the other Smart Window tests.
  usePrefs([["browser.newtab.preload", true]]);

  afterEach(async () => {
    await closeTestWindows();
  });

  it("removes the preloaded New Tab page", async () => {
    const win = closeAfterTest(await BrowserTestUtils.openNewBrowserWindow());
    NewTabPagePreloading.maybeCreatePreloadedBrowser(win);
    await TestUtils.waitForCondition(
      () => win.gBrowser.preloadedBrowser,
      "Wait for the preloaded New Tab page"
    );
    const classicPreloadedBrowser = win.gBrowser.preloadedBrowser;
    Assert.ok(
      win.gBrowser.preloadedBrowser,
      "Classic window should have a preloaded New Tab page"
    );

    AIWindow.toggleAIWindow(win, true);

    Assert.notEqual(
      win.gBrowser.preloadedBrowser,
      classicPreloadedBrowser,
      "Preloaded New Tab page should be removed after toggling to AI Window"
    );
  });
});

describe("Switching a window between Classic and Smart", () => {
  afterEach(async () => {
    await closeTestWindows();
  });

  it("reloads a Classic New Tab page as the Smart Window page", async () => {
    const win = closeAfterTest(await BrowserTestUtils.openNewBrowserWindow());
    const browser = BrowserTestUtils.addTab(
      win.gBrowser,
      "about:newtab"
    ).linkedBrowser;
    await BrowserTestUtils.browserLoaded(browser, false, "about:newtab");
    Assert.equal(
      browser.currentURI.spec,
      "about:newtab",
      "Tab should initially load about:newtab"
    );

    AIWindow.toggleAIWindow(win, true);

    await BrowserTestUtils.browserLoaded(browser, false, url =>
      AIWindow.isAIWindowContentPage(Services.io.newURI(url))
    );
    Assert.ok(
      AIWindow.isAIWindowContentPage(browser.currentURI),
      "New tab should reload to AI Window New Tab after toggle"
    );
  });

  it("reloads the Smart Window page as a Classic New Tab page", async () => {
    const win = closeAfterTest(
      await BrowserTestUtils.openNewBrowserWindow({ aiWindow: true })
    );
    const browser = BrowserTestUtils.addTab(
      win.gBrowser,
      AIWindow.newTabURL
    ).linkedBrowser;
    await BrowserTestUtils.browserLoaded(browser, false, url =>
      AIWindow.isAIWindowContentPage(Services.io.newURI(url))
    );
    Assert.ok(
      AIWindow.isAIWindowContentPage(browser.currentURI),
      "Tab should initially load AI Window URL"
    );

    AIWindow.toggleAIWindow(win, false);

    await BrowserTestUtils.browserLoaded(browser, false, "about:newtab");
    Assert.equal(
      browser.currentURI.spec,
      "about:newtab",
      "AI Window New Tab should reload to about:newtab after toggle to Classic mode"
    );
  });
});
