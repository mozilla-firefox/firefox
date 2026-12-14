/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

// The content process sizes its document to the screen when it enters DOM
// fullscreen, and the parent sends the size of the browser afterwards. Check
// that the content still ends up with that size when entering DOM fullscreen
// doesn't change it, as when the toolbox is already autohidden in fullscreen on
// a screen that the window doesn't fully cover (bug 2100540).

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [["full-screen-api.ignore-widgets", true]],
  });
});

function getContentSize(browser) {
  return SpecialPowers.spawn(browser, [], () => ({
    width: content.innerWidth,
    height: content.innerHeight,
  }));
}

function getBrowserSize(browser) {
  let { width, height } = browser.getBoundingClientRect();
  return { width: Math.round(width), height: Math.round(height) };
}

async function resizeWindow(width, height) {
  if (window.outerWidth == width && window.outerHeight == height) {
    return;
  }
  let resized = BrowserTestUtils.waitForEvent(window, "resize");
  window.resizeTo(width, height);
  await resized;
}

add_task(async function test_content_gets_browser_size() {
  let { outerWidth, outerHeight } = window;
  let { availWidth, availHeight } = screen;
  // Keep the window smaller than the screen, so that the content's guess at
  // its fullscreen size is wrong.
  await resizeWindow(availWidth - 200, availHeight - 200);
  registerCleanupFunction(() => resizeWindow(outerWidth, outerHeight));

  await BrowserTestUtils.withNewTab("https://example.com/", async browser => {
    // Hide the chrome around the browser the way autohide does in fullscreen,
    // so that entering DOM fullscreen leaves the browser's size unchanged.
    let contentResized = BrowserTestUtils.waitForContentEvent(
      browser,
      "resize"
    );
    gNavToolbox.collapsed = true;
    document.documentElement.toggleAttribute(
      "fullscreenNavToolboxHidden",
      true
    );
    try {
      await contentResized;
      let before = getBrowserSize(browser);
      Assert.deepEqual(
        await getContentSize(browser),
        before,
        "Content has the browser's size before entering DOM fullscreen"
      );

      // BrowserParent sends the dimensions from a fullscreenchange listener on
      // the window root, which runs after this one, so also wait for a tick.
      let chromeFullscreenChange = BrowserTestUtils.waitForEvent(
        document,
        "fullscreenchange"
      );
      await DOMFullscreenTestUtils.changeFullscreen(browser, true);
      await chromeFullscreenChange;
      await TestUtils.waitForTick();
      is(document.fullscreenElement, browser, "Entered DOM fullscreen");

      Assert.deepEqual(
        getBrowserSize(browser),
        before,
        "Browser size didn't change when entering DOM fullscreen"
      );
      Assert.deepEqual(
        await getContentSize(browser),
        before,
        "Content has the browser's size in DOM fullscreen"
      );

      await DOMFullscreenTestUtils.changeFullscreen(browser, false);
    } finally {
      gNavToolbox.collapsed = false;
      document.documentElement.removeAttribute("fullscreenNavToolboxHidden");
    }
  });
});
