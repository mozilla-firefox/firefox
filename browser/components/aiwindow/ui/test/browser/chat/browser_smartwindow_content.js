/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

let win;

add_setup(async function () {
  win = await openSharedAIWindow();
});

describe("smartwindow-content attribute", () => {
  beforeEach(async () => {
    await openOnlyAIWindowTab(win);
  });

  it("is set on the Smart Window page's browser", async () => {
    const browser = win.gBrowser.selectedBrowser;

    await BrowserTestUtils.waitForMutationCondition(
      browser,
      { attributes: true, attributeFilter: ["smartwindow-content"] },
      () => browser.hasAttribute("smartwindow-content")
    );
  });

  it("is not set on a regular page's browser", async () => {
    const tab = await BrowserTestUtils.openNewForegroundTab(
      win.gBrowser,
      "https://example.com/"
    );

    Assert.ok(
      !tab.linkedBrowser.hasAttribute("smartwindow-content"),
      "Regular browser shouldn't have the smartwindow-content attribute"
    );

    BrowserTestUtils.removeTab(tab, { skipSessionStore: true });
  });
});
