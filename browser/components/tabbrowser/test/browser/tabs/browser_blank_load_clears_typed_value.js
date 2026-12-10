/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

// Loading about:blank into a new browser clears text typed into the address
// bar, unlike loading an initial page such as about:newtab.

const { UrlbarTestUtils } = ChromeUtils.importESModule(
  "resource://testing-common/UrlbarTestUtils.sys.mjs"
);

add_task(async function () {
  let tab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    "about:blank"
  );
  let browser = tab.linkedBrowser;
  is(browser.currentURI.spec, "about:blank", "The browser shows about:blank");

  gURLBar.focus();
  gURLBar.value = "fo";
  EventUtils.sendString("o");
  is(browser.urlbarOverrideValue, "foo", "The typed value is the override");
  await UrlbarTestUtils.promiseSearchComplete(window);
  await UrlbarTestUtils.promisePopupClose(window);

  let loaded = BrowserTestUtils.browserLoaded(browser, false, "about:blank");
  BrowserTestUtils.startLoadingURIString(browser, "about:blank");
  await loaded;

  is(browser.urlbarOverrideValue, null, "The typed value is cleared");
  is(gURLBar.value, "", "The address bar shows the loaded page");

  BrowserTestUtils.removeTab(tab);
});
