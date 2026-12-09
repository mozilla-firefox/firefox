/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

describe("smartwindow-content attribute", () => {
  const page = useSharedAIWindow();

  it("is set on the Smart Window page's browser", async () => {
    const browser = page.browser;

    await waitForAttribute(
      browser,
      "smartwindow-content",
      () => browser.hasAttribute("smartwindow-content"),
      "Wait for the smartwindow-content attribute"
    );
  });

  it("is not set on a regular page's browser", async () => {
    const tab = await page.openTab("https://example.com/");

    Assert.ok(
      !tab.linkedBrowser.hasAttribute("smartwindow-content"),
      "Regular browser shouldn't have the smartwindow-content attribute"
    );
  });
});
