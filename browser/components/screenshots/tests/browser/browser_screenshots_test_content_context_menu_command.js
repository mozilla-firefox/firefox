/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

describe("Take Screenshot from the content context menu", () => {
  const menu = document.getElementById("contentAreaContextMenu");
  let tab;
  let helper;

  beforeEach(async () => {
    // Serve the suite's short-page fixture from the local HTTPS test alias.
    const pageURL = "https://example.com" + new URL(SHORT_TEST_PAGE).pathname;
    tab = await BrowserTestUtils.openNewForegroundTab(gBrowser, pageURL);
    helper = new ScreenshotsHelper(tab.linkedBrowser);
  });

  afterEach(async () => {
    try {
      if (menu.state !== "closed") {
        const hidden = BrowserTestUtils.waitForPopupEvent(menu, "hidden");
        menu.hidePopup();
        await hidden;
      }
      if (helper?.panel && BrowserTestUtils.isVisible(helper.panel)) {
        // The overlay handles Escape in the content process.
        await helper.escapeKeyInContent();
        await helper.waitForOverlayClosed();
      }
    } finally {
      if (tab) {
        await BrowserTestUtils.removeTab(tab);
      }
    }
  });

  it("opens the screenshot overlay", async () => {
    helper.assertPanelNotVisible();

    const shown = BrowserTestUtils.waitForPopupEvent(menu, "shown");
    await BrowserTestUtils.synthesizeMouseAtCenter(
      "#testPageElement",
      { type: "contextmenu", button: 2 },
      tab.linkedBrowser
    );
    await shown;

    const hidden = BrowserTestUtils.waitForPopupEvent(menu, "hidden");
    menu.activateItem(menu.querySelector("#context-take-screenshot"));
    await hidden;
    await helper.waitForOverlay();
  });
});
