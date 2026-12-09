/* Any copyright is dedicated to the Public Domain.
   https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const TRANSPARENT_PAGE_URL = `data:text/html,<!DOCTYPE html>
    <html style="background: transparent;">
    <head><title>Transparent Test Page</title></head>
    <body style="background: transparent; color: white;">
      <h1>This page tries to be transparent</h1>
    </body>
    </html>`;

describe("Smart Window browser transparency", () => {
  let win;

  beforeEach(async () => {
    win ??= await openSharedAIWindow();
  });

  // First, so the window still shows the tab it opened with.
  it("is on in a new Smart Window", () => {
    Assert.ok(
      isBrowserTransparent(win.gBrowser.selectedBrowser),
      "Browser should be transparent on new AI window"
    );
  });

  describe("in a new tab", () => {
    let tab;

    afterEach(() => {
      if (tab) {
        BrowserTestUtils.removeTab(tab, { skipSessionStore: true });
        tab = null;
      }
    });

    it("is on for the Smart Window page", async () => {
      tab = await BrowserTestUtils.openNewForegroundTab(
        win.gBrowser,
        AIWINDOW_URL
      );

      Assert.ok(
        isBrowserTransparent(tab.linkedBrowser),
        "Browser should be transparent on new AI window tab"
      );
      Assert.equal(
        tab.linkedBrowser.currentURI.spec,
        AIWINDOW_URL,
        "New tab should be on AI window URL"
      );
    });

    it("is on for the first run page", async () => {
      tab = await BrowserTestUtils.openNewForegroundTab(
        win.gBrowser,
        FIRSTRUN_URL
      );

      Assert.ok(
        isBrowserTransparent(tab.linkedBrowser),
        "Browser should be transparent on new firstrun page"
      );
      Assert.equal(
        tab.linkedBrowser.currentURI.spec,
        FIRSTRUN_URL,
        "New tab should be on firstrun URL"
      );
    });
  });

  describe("on the Smart Window page", () => {
    let browser;

    beforeEach(async () => {
      await openOnlyAIWindowTab(win);
      browser = win.gBrowser.selectedBrowser;
    });

    it("is removed after navigating to a web page", async () => {
      Assert.ok(
        isBrowserTransparent(browser),
        "Browser should be transparent on new AI window tab"
      );

      await promiseNavigateAndLoad(browser, "https://example.com/");

      Assert.equal(
        browser.currentURI.spec,
        "https://example.com/",
        "Browser should be on example.com after navigation"
      );
      Assert.ok(
        !isBrowserTransparent(browser),
        "Browser should not have transparent attribute after navigation"
      );
    });

    it("stays off for a page with a transparent background", async () => {
      Assert.ok(
        isBrowserTransparent(browser),
        "Browser should be transparent on new AI window tab"
      );

      const loaded = BrowserTestUtils.browserLoaded(browser, false, url =>
        url.startsWith("data:")
      );
      BrowserTestUtils.startLoadingURIString(browser, TRANSPARENT_PAGE_URL);
      await loaded;
      await BrowserTestUtils.waitForMutationCondition(
        browser,
        { attributes: true },
        () => !isBrowserTransparent(browser)
      );

      Assert.ok(
        !isBrowserTransparent(browser),
        "Browser does not have transparent attribute"
      );
      await SpecialPowers.spawn(browser, [], async () => {
        const bodyStyle = content.window.getComputedStyle(
          content.document.body
        );
        const htmlStyle = content.window.getComputedStyle(
          content.document.documentElement
        );
        Assert.equal(
          bodyStyle.backgroundColor,
          "rgba(0, 0, 0, 0)",
          "Body background should be transparent"
        );
        Assert.equal(
          htmlStyle.backgroundColor,
          "rgba(0, 0, 0, 0)",
          "HTML background should be transparent"
        );
      });
      const [r, g, b, a] = await getCenterPixel(win, browser);
      Assert.equal(
        a,
        255,
        "Background should be fully opaque (not system transparent)"
      );
      Assert.equal(
        r,
        255,
        "Background red channel should be 255 (white background)"
      );
      Assert.equal(
        g,
        255,
        "Background green channel should be 255 (white background)"
      );
      Assert.equal(
        b,
        255,
        "Background blue channel should be 255 (white background)"
      );
    });

    it("is restored after navigating back to the Smart Window page", async () => {
      await promiseNavigateAndLoad(browser, "https://example.com/");
      Assert.equal(
        browser.currentURI.spec,
        "https://example.com/",
        "Browser should be on example.com"
      );
      Assert.ok(
        !isBrowserTransparent(browser),
        "Browser should not be transparent on example.com"
      );

      await promiseNavigateAndLoad(browser, AIWINDOW_URL);

      Assert.ok(
        isBrowserTransparent(browser),
        "Browser should be transparent again after returning to AI window URL"
      );
      Assert.equal(
        browser.currentURI.spec,
        AIWINDOW_URL,
        "Browser should be back on AI window URL"
      );
    });
  });
});

/**
 * @param {XULBrowser} browser
 * @returns {boolean} Whether the browser has the transparent attribute.
 */
function isBrowserTransparent(browser) {
  return browser.hasAttribute("transparent");
}

/**
 * Draws a snapshot of the browser's top left 100px square over white.
 *
 * @param {ChromeWindow} win - The browser's window
 * @param {XULBrowser} browser
 * @returns {Promise<Uint8ClampedArray>} RGBA of the square's center pixel.
 */
async function getCenterPixel(win, browser) {
  const rect = new DOMRect(0, 0, 100, 100);
  const snapshot =
    await browser.browsingContext.currentWindowGlobal.drawSnapshot(
      rect,
      1,
      "rgb(255, 255, 255)"
    );
  const canvas = win.document.createElementNS(
    "http://www.w3.org/1999/xhtml",
    "canvas"
  );
  canvas.width = rect.width;
  canvas.height = rect.height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(snapshot, 0, 0);
  snapshot.close();
  return ctx.getImageData(50, 50, 1, 1).data;
}
