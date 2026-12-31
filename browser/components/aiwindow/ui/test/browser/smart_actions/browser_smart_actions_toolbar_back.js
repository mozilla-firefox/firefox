/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// The default engine head-common.js installs.
const SEARCH_URL = "https://example.org/aiwindow-test-serp/?q=chili";

describe("Smart actions toolbar back to results", () => {
  const page = useFeaturesWindow();
  useTelemetry();

  afterEach(async () => {
    await loadInTab(page.tab, "about:blank");
  });

  it("leaves going one page back to the Back button", async () => {
    // A tab of its own, since the others' history has older results.
    const pageTab = await page.openTab(SEARCH_URL);

    await loadInTab(pageTab, kindUrl("event"));

    await waitForLocalActions(page.win, ["smart-actions-watch-event"]);
    Assert.ok(
      !hasLocalAction(page.win, "smart-actions-back-to-results"),
      "Leaves going back to the Back button"
    );
  });

  it("leaves results one page back to the Back button", async () => {
    await loadInTab(page.tab, SEARCH_URL);
    await loadInTab(page.tab, `${SEARCH_URL}&more`);

    await loadInTab(page.tab, kindUrl("event"));

    await waitForLocalActions(page.win, ["smart-actions-watch-event"]);
    Assert.ok(
      !hasLocalAction(page.win, "smart-actions-back-to-results"),
      "Leaves going back to the Back button"
    );
  });

  it("counts a page's anchors as one page", async () => {
    await loadInTab(page.tab, SEARCH_URL);
    const url = kindUrl("event");
    await loadInTab(page.tab, url);
    await waitForLocalActions(page.win, ["smart-actions-watch-event"]);
    const anchored = BrowserTestUtils.waitForLocationChange(
      page.win.gBrowser,
      `${url}#details`
    );

    await SpecialPowers.spawn(page.tab.linkedBrowser, [], () => {
      content.location.hash = "details";
    });

    await anchored;
    await readMetadata(page.tab);
    Assert.ok(
      !hasLocalAction(page.win, "smart-actions-back-to-results"),
      "Leaves going back to the Back button"
    );
    await loadInTab(page.tab, kindUrl("recipe"));
    await waitForLocalActions(page.win, ["smart-actions-back-to-results"]);
    const back = BrowserTestUtils.waitForLocationChange(
      page.win.gBrowser,
      SEARCH_URL
    );

    clickAction(page.win, "smart-actions-back-to-results");

    await back;
    const click = await waitForClick("back_to_results");
    Assert.equal(
      click.pages_back,
      "2",
      "Counts the page and its anchor as one page back"
    );
  });

  it("goes back to the search results the page came from", async () => {
    await loadInTab(page.tab, SEARCH_URL);
    await loadInTab(page.tab, kindUrl("recipe"));
    await loadInTab(page.tab, kindUrl("event"));
    await waitForLocalActions(page.win, [
      "smart-actions-back-to-results",
      "smart-actions-watch-event",
    ]);
    const back = BrowserTestUtils.waitForLocationChange(
      page.win.gBrowser,
      SEARCH_URL
    );

    clickAction(page.win, "smart-actions-back-to-results");

    await back;
  });

  it("doesn't go back from a search to an earlier one", async () => {
    await loadInTab(page.tab, SEARCH_URL);
    await loadInTab(page.tab, newPageUrl());
    await loadInTab(page.tab, `${SEARCH_URL}+soup`);

    await readMetadata(page.tab);
    Assert.deepEqual(
      toolbarIds(page.win),
      SUGGEST,
      "Only the suggest button shows"
    );
  });

  it("goes back to the search results from a page declaring nothing", async () => {
    await loadInTab(page.tab, SEARCH_URL);
    await loadInTab(page.tab, newPageUrl());
    await loadInTab(page.tab, newPageUrl());

    await waitForLocalActions(page.win, ["smart-actions-back-to-results"]);
  });
});
