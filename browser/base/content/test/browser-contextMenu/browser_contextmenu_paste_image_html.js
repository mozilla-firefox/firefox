/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

// Mochitest serves the same fixture on both origins.
const FIXTURE_PATH =
  getRootDirectory(gTestPath).replace("chrome://mochitests/content", "") +
  "file_contextmenu_paste_image_html.html";
const SOURCE_URL = `https://example.org${FIXTURE_PATH}`;
const DESTINATION_URL = `https://test1.example.org${FIXTURE_PATH}`;
const GLOBAL_CLIPBOARD = Ci.nsIClipboard.kGlobalClipboard;

async function copyUsingContentMenu(browser, selector, itemId) {
  const menu = document.getElementById("contentAreaContextMenu");
  const shown = BrowserTestUtils.waitForPopupEvent(menu, "shown");
  try {
    await BrowserTestUtils.synthesizeMouseAtCenter(
      selector,
      { type: "contextmenu", button: 2 },
      browser
    );
    await shown;

    const item = document.getElementById(itemId);
    Assert.ok(item && !item.hidden && !item.disabled, itemId + " is available");
    await BrowserTestUtils.activateMenuItem(item);
  } finally {
    if (menu.state !== "closed") {
      const hidden = BrowserTestUtils.waitForPopupEvent(menu, "hidden");
      menu.hidePopup();
      await hidden;
    }
  }
}

async function pasteInTab(tab) {
  await BrowserTestUtils.switchTab(gBrowser, tab);
  const browser = tab.linkedBrowser;
  await SpecialPowers.spawn(browser, [], () => {
    delete content.document.body.dataset.pasteResult;
    content.document.getElementById("paste-target").focus();
  });
  EventUtils.synthesizeKey("v", { accelKey: true });
  return SpecialPowers.spawn(browser, [], async () => {
    const result = await ContentTaskUtils.waitForCondition(
      () => content.document.body.dataset.pasteResult,
      "The destination page handled the paste event"
    );
    return JSON.parse(result);
  });
}

add_task(async function test_paste_image_and_selected_html_between_origins() {
  await SpecialPowers.pushPrefEnv({
    set: [["clipboard.imageAsFile.enabled", false]],
  });

  info("Opening the clipboard fixtures");
  const destinationTab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    DESTINATION_URL
  );
  registerCleanupFunction(() => BrowserTestUtils.removeTab(destinationTab));
  const sourceTab = await BrowserTestUtils.openNewForegroundTab(
    gBrowser,
    SOURCE_URL
  );
  registerCleanupFunction(() => BrowserTestUtils.removeTab(sourceTab));
  const browser = sourceTab.linkedBrowser;

  registerCleanupFunction(() =>
    Services.clipboard.emptyClipboard(GLOBAL_CLIPBOARD)
  );
  // Seed the clipboard with text so a stale PNG cannot satisfy the image wait.
  SpecialPowers.clipboardCopyString("before copying the image");

  info("Copying the image through the context menu");
  await BrowserTestUtils.waitForPaintingUnsuppressed(browser.browsingContext);
  await copyUsingContentMenu(
    browser,
    "#source-image",
    "context-copyimage-contents"
  );
  await TestUtils.waitForCondition(
    () =>
      Services.clipboard.hasDataMatchingFlavors(
        ["image/png"],
        GLOBAL_CLIPBOARD
      ),
    "Copy Image publishes PNG data"
  );
  Assert.deepEqual(
    await pasteInTab(destinationTab),
    { width: 2, height: 2, pixel: [255, 0, 0, 255] },
    "Pasting preserves the PNG dimensions and the top-left pixel's RGBA values"
  );

  info("Copying the selected HTML through the context menu");
  await BrowserTestUtils.switchTab(gBrowser, sourceTab);
  await SpecialPowers.spawn(browser, [], () => {
    const text = content.document.getElementById("source-text");
    content.getSelection().selectAllChildren(text);
  });
  await SimpleTest.promiseClipboardChange(
    markup => markup.includes("clipboard"),
    () => copyUsingContentMenu(browser, "#source-text strong", "context-copy"),
    "text/html"
  );
  Assert.deepEqual(
    await pasteInTab(destinationTab),
    { plain: "Rich clipboard sample", bold: "clipboard" },
    "Pasting transfers plain text and preserves the selected HTML markup"
  );
});
