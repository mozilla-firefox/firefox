/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { BrowserThumbnails } = ChromeUtils.importESModule(
  "moz-src:///browser/modules/BrowserThumbnails.sys.mjs"
);

add_task(async function test_each_window_has_its_own_instance() {
  let win = await BrowserTestUtils.openNewBrowserWindow();
  await win.gBrowserInit.idleTasksFinished.promise;

  let mainTopSites = BrowserThumbnails.getTopSiteURLs(window);
  let newTopSites = BrowserThumbnails.getTopSiteURLs(win);
  Assert.ok(
    mainTopSites && newTopSites,
    "Each window's idle tasks create its thumbnails instance"
  );
  Assert.notStrictEqual(
    mainTopSites,
    newTopSites,
    "Each window caches its own top site URLs"
  );

  BrowserThumbnails.clearTopSiteURLCache(win);
  Assert.notStrictEqual(
    BrowserThumbnails.getTopSiteURLs(win),
    newTopSites,
    "Clearing a window's cache replaces its top site URLs"
  );
  Assert.strictEqual(
    BrowserThumbnails.getTopSiteURLs(window),
    mainTopSites,
    "Clearing one window's cache leaves the other window's alone"
  );

  await BrowserTestUtils.closeWindow(win);
  Assert.strictEqual(
    BrowserThumbnails.getTopSiteURLs(win),
    undefined,
    "Closing a window removes its instance"
  );
  Assert.strictEqual(
    BrowserThumbnails.getTopSiteURLs(window),
    mainTopSites,
    "Closing a window leaves the other window's instance alone"
  );

  BrowserThumbnails.clearTopSiteURLCache(window);
});

add_task(async function test_window_closing_during_capture() {
  const { sinon } = ChromeUtils.importESModule(
    "resource://testing-common/Sinon.sys.mjs"
  );
  const { NewTabUtils } = ChromeUtils.importESModule(
    "resource://gre/modules/NewTabUtils.sys.mjs"
  );
  const url = "https://example.com/";
  let resolveTopSites;
  const sandbox = sinon.createSandbox();
  const getTopSites = sandbox
    .stub(NewTabUtils.activityStreamLinks, "getTopSites")
    .returns(new Promise(resolve => (resolveTopSites = resolve)));

  try {
    let win = await BrowserTestUtils.openNewBrowserWindow();
    // So the window's thumbnails instance follows the load.
    await win.gBrowserInit.idleTasksFinished.promise;
    BrowserTestUtils.startLoadingURIString(win.gBrowser.selectedBrowser, url);
    await BrowserTestUtils.browserLoaded(
      win.gBrowser.selectedBrowser,
      false,
      url
    );
    // The capture starts a second after the load, in an idle callback, then
    // waits for the top sites.
    // eslint-disable-next-line mozilla/no-arbitrary-setTimeout
    await new Promise(resolve => win.setTimeout(resolve, 1100));
    await new Promise(resolve => win.requestIdleCallback(resolve));
    Assert.ok(getTopSites.called, "The top sites are being read");
    await BrowserTestUtils.closeWindow(win);

    // A capture going on with the closed window would reject here.
    resolveTopSites([{ url }]);
    await TestUtils.waitForTick();
  } finally {
    sandbox.restore();
  }
});
