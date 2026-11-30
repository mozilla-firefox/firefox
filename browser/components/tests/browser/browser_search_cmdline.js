/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { SearchTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/SearchTestUtils.sys.mjs"
);
const { SearchService } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/search/SearchService.sys.mjs"
);

const { sinon } = ChromeUtils.importESModule(
  "resource://testing-common/Sinon.sys.mjs"
);

SearchTestUtils.init(this);

const SEARCH_URL = "https://www.example.com/search?q=foo";

const PRIVATE_SEARCH_BASE = "https://www.example.com/private";
const PRIVATE_SEARCH_URL = PRIVATE_SEARCH_BASE + "?q=foo";
const POST_SEARCH_URL = "https://www.example.com/post";

/**
 * Execute --search foo command.
 *
 * @param  {...string} flags
 *   Additional arguments.
 */
function runSearch(...flags) {
  let cmdLine = Cu.createCommandLine(
    [...flags, "--search", "foo"],
    null,
    Ci.nsICommandLine.STATE_REMOTE_AUTO
  );
  Cc["@mozilla.org/browser/clh;1"]
    .getService(Ci.nsICommandLineHandler)
    .handle(cmdLine);
}

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.search.separatePrivateDefault.enabled", true],
      ["browser.search.separatePrivateDefault.featureGate", true],
    ],
  });
  await SearchTestUtils.updateRemoteSettingsConfig([
    { identifier: "basic" },
    {
      identifier: "private",
      base: {
        urls: {
          search: {
            base: PRIVATE_SEARCH_BASE,
            searchTermParamName: "q",
          },
        },
      },
    },
    {
      identifier: "post",
      base: {
        urls: {
          search: {
            base: POST_SEARCH_URL,
            method: "POST",
            searchTermParamName: "q",
          },
        },
      },
    },
    { recordType: "defaultEngines", globalDefaultPrivate: "private" },
  ]);
});

add_task(async function newTab() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.link.open_newwindow", Ci.nsIBrowserDOMWindow.OPEN_NEWTAB]],
  });

  let tabPromise = BrowserTestUtils.waitForNewTab(gBrowser, SEARCH_URL, true);
  runSearch();
  let tab = await tabPromise;
  Assert.ok(true, "Opened in new tab");

  BrowserTestUtils.removeTab(tab);
  await SpecialPowers.popPrefEnv();
});

add_task(async function overridePref() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.link.open_newwindow", Ci.nsIBrowserDOMWindow.OPEN_NEWWINDOW],
      [
        "browser.link.open_newwindow.override.external",
        Ci.nsIBrowserDOMWindow.OPEN_NEWTAB,
      ],
    ],
  });

  let tabPromise = BrowserTestUtils.waitForNewTab(gBrowser, SEARCH_URL, true);
  runSearch();
  Assert.ok(true, "Opened in new tab");

  BrowserTestUtils.removeTab(await tabPromise);
  await SpecialPowers.popPrefEnv();
});

add_task(async function currentTab() {
  await SpecialPowers.pushPrefEnv({
    set: [
      [
        "browser.link.open_newwindow",
        Ci.nsIBrowserDOMWindow.OPEN_CURRENTWINDOW,
      ],
    ],
  });

  let loaded = BrowserTestUtils.browserLoaded(
    gBrowser.selectedBrowser,
    false,
    SEARCH_URL
  );
  runSearch();
  await loaded;
  Assert.ok(true, "Opened in current tab");

  await SpecialPowers.popPrefEnv();
});

add_task(async function newWindow() {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.link.open_newwindow", Ci.nsIBrowserDOMWindow.OPEN_NEWWINDOW],
    ],
  });

  let winPromise = BrowserTestUtils.waitForNewWindow({ url: SEARCH_URL });
  runSearch();
  let win = await winPromise;
  Assert.ok(true, "Opened a window");

  await BrowserTestUtils.closeWindow(win);
  await SpecialPowers.popPrefEnv();
});

add_task(async function newPrivateTab() {
  await SpecialPowers.pushPrefEnv({
    set: [["browser.link.open_newwindow", Ci.nsIBrowserDOMWindow.OPEN_NEWTAB]],
  });

  let winPromise = BrowserTestUtils.waitForNewWindow({
    url: PRIVATE_SEARCH_URL,
  });
  runSearch("--private");
  let win = await winPromise;
  Assert.ok(PrivateBrowsingUtils.isWindowPrivate(win), "Window is private");

  let tabPromise = BrowserTestUtils.waitForNewTab(
    win.gBrowser,
    PRIVATE_SEARCH_URL,
    true
  );
  runSearch("--private");
  await tabPromise;
  Assert.equal(
    win.gBrowser.tabs.length,
    2,
    "Search opened a tab in the private window"
  );

  await BrowserTestUtils.closeWindow(win);
  await SpecialPowers.popPrefEnv();
});

add_task(async function postEngine() {
  await SearchService.setDefault(
    SearchService.getEngineById("post"),
    SearchService.CHANGE_REASON.UNKNOWN
  );

  let openLinkIn = window.openLinkIn;
  let postData;
  let stub = sinon.stub(window, "openLinkIn").callsFake((...args) => {
    postData = SearchTestUtils.getPostDataString(args[2]);
    args[2].postData.QueryInterface(Ci.nsISeekableStream).seek(0, 0);
    return openLinkIn(...args);
  });
  let tabPromise = BrowserTestUtils.waitForNewTab(
    gBrowser,
    POST_SEARCH_URL,
    true
  );
  runSearch();
  BrowserTestUtils.removeTab(await tabPromise);
  stub.restore();

  Assert.equal(postData, "q=foo", "Post data is passed");
});
