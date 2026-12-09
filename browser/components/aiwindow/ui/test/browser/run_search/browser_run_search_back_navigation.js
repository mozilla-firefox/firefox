/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const PAGE_1 = "https://example.com/";
const PAGE_3 = "https://example.net/";

describe("Back after an assistant search", () => {
  let tab;

  beforeEach(async () => {
    // Wait for the page's network stop as well as its load: runSearch waits
    // for the next stop of the selected tab, and a late one from this load
    // would let it read the results page before it has loaded (bug 2044240).
    tab = await BrowserTestUtils.openNewForegroundTab({
      gBrowser,
      url: PAGE_1,
      waitForStateStop: true,
    });
  });

  afterEach(() => {
    if (tab) {
      BrowserTestUtils.removeTab(tab, { skipSessionStore: true });
    }
    tab = null;
  });

  it("marks the results entry as interacted", async () => {
    const browser = tab.linkedBrowser;

    await driveRunSearch(browser, "test query");

    const sh = browser.browsingContext.sessionHistory;
    const serp = sh.getEntryAtIndex(sh.index);
    Assert.equal(serp.URI.spec, SERP_URL, "Current entry should be the SERP");
    Assert.ok(
      serp.hasUserInteraction,
      "Assistant-initiated SERP entry should have hasUserInteraction set"
    );
  });

  it("lands on the results page instead of skipping past it", async () => {
    const browser = tab.linkedBrowser;
    await driveRunSearch(browser, "test query");
    const onPage3 = BrowserTestUtils.browserLoaded(browser, false, PAGE_3);
    BrowserTestUtils.startLoadingURIString(browser, PAGE_3);
    await onPage3;

    const onSerp = BrowserTestUtils.waitForLocationChange(gBrowser, SERP_URL);
    gBrowser.goBack(true);
    await onSerp;

    Assert.equal(
      browser.currentURI.spec,
      SERP_URL,
      "Back from PAGE_3 should land on the SERP rather than skip past it"
    );
  });
});
