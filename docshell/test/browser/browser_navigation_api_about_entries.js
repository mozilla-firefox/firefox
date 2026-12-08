/* Any copyright is dedicated to the Public Domain.
   http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const URL = "about:networking#tlstokens";

async function navigateToFragment(browser) {
  await SpecialPowers.spawn(browser, [], () => {
    content.location.hash = "dnslookuptool";
  });
}

async function goBackToFirstEntry(browser) {
  await SpecialPowers.spawn(browser, [URL], async url => {
    let popped = new Promise(resolve =>
      content.addEventListener("popstate", resolve, { once: true })
    );
    content.history.back();
    await popped;

    is(content.location.href, url, "location after back");
    is(content.navigation.currentEntry.url, url, "currentEntry.url after back");
  });
}

add_task(async function test_back() {
  await BrowserTestUtils.withNewTab(URL, async browser => {
    await navigateToFragment(browser);
    await goBackToFirstEntry(browser);
  });
});

add_task(async function test_back_after_reload() {
  await BrowserTestUtils.withNewTab(URL, async browser => {
    await navigateToFragment(browser);

    let loaded = BrowserTestUtils.browserLoaded(browser);
    browser.reload();
    await loaded;

    await goBackToFirstEntry(browser);
  });
});

add_task(async function test_back_after_duplicate_tab() {
  await BrowserTestUtils.withNewTab(URL, async browser => {
    await navigateToFragment(browser);

    let tab = gBrowser.duplicateTab(gBrowser.getTabForBrowser(browser));
    await BrowserTestUtils.waitForEvent(tab, "SSTabRestored");

    await goBackToFirstEntry(tab.linkedBrowser);
    BrowserTestUtils.removeTab(tab);
  });
});
