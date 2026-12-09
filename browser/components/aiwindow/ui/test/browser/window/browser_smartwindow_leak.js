/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * Test for memory leaks from loading the smart window page.
 */
describe("Smart Window page leaks", () => {
  const tabs = useTabs();

  beforeEach(async () => {
    await tabs.open(AIWINDOW_URL);
  });

  afterEach(() => {
    AIWindow.toggleAIWindow(window, false);
  });

  it("switches the window to Smart and back while the page is open", () => {
    AIWindow.toggleAIWindow(window, true);

    Assert.ok(
      AIWindowTestUtils.isAIWindow(window),
      "The window is a Smart Window after switching to it"
    );

    AIWindow.toggleAIWindow(window, false);

    Assert.ok(
      !AIWindowTestUtils.isAIWindow(window),
      "The window is a Classic Window after switching back"
    );
  });
});
