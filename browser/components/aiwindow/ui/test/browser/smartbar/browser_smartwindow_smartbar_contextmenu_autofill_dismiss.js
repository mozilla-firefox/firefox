/* Any copyright is dedicated to the Public Domain.
 * https://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests that the Smartbar input context menu in the AI window has the
 * adaptive autofill Dismiss/Forget.
 */

"use strict";

const ADAPTIVE_URL = "https://example.com/adaptive-page";
const SEARCH_STRING = "exa";
const ADAPTIVE_INPUT = "exa";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
  UrlbarUtils: "moz-src:///browser/components/urlbar/UrlbarUtils.sys.mjs",
});

let win;

add_setup(async function () {
  await SpecialPowers.pushPrefEnv({
    set: [
      ["browser.urlbar.autoFill", true],
      ["browser.urlbar.autoFill.adaptiveHistory.enabled", true],
      ["browser.urlbar.autoFill.adaptiveHistory.minCharsThreshold", 0],
      ["browser.urlbar.autoFill.adaptiveHistory.useCountThreshold", 0],
      ["browser.urlbar.suggest.quicksuggest.sponsored", false],
      ["browser.urlbar.suggest.quicksuggest.nonsponsored", false],
    ],
  });

  registerCleanupFunction(async () => {
    await lazy.PlacesUtils.history.clear();
    await lazy.PlacesUtils.bookmarks.eraseEverything();
  });

  win = await openSharedAIWindow();
});

describe("Smartbar context menu on an adaptive autofill", () => {
  let browser;

  beforeEach(async () => {
    await lazy.PlacesUtils.history.clear();
    await addAdaptiveHistoryEntry(ADAPTIVE_URL, ADAPTIVE_INPUT);
    await openOnlyAIWindowTab(win);
    browser = win.gBrowser.selectedBrowser;
    await typeInSmartbar(browser, SEARCH_STRING);
  });

  afterEach(async () => {
    await lazy.PlacesUtils.history.clear();
  });

  it("blocks the autofilled page when Dismiss is picked", async () => {
    await triggerContextMenuCommand(browser, "urlbar-input-dismiss-autofill");

    const originId = await PlacesTestUtils.getDatabaseValue(
      "moz_places",
      "origin_id",
      { url: ADAPTIVE_URL }
    );
    await TestUtils.waitForCondition(
      async () => (await getBlockPagesUntil(originId)) > Date.now(),
      "block_pages_until_ms should be set after smartbar context-menu dismiss"
    );
    Assert.greater(
      await getBlockPagesUntil(originId),
      Date.now(),
      "Dismiss recorded a page-level autofill block"
    );
  });

  it("removes the autofilled page from history when Forget is picked", async () => {
    await triggerContextMenuCommand(
      browser,
      "urlbar-input-remove-from-history"
    );

    await TestUtils.waitForCondition(
      async () => !(await lazy.PlacesUtils.history.fetch(ADAPTIVE_URL)),
      "URL should be removed from history after Forget"
    );
    Assert.equal(
      await lazy.PlacesUtils.history.fetch(ADAPTIVE_URL),
      null,
      "Forget removed the URL from history"
    );
  });
});

/**
 * Adds a typed visit to a URL and enough input history for the input to
 * autofill it adaptively.
 *
 * @param {string} url
 * @param {string} input - The typed text the input history records
 * @param {number} [useCount]
 */
async function addAdaptiveHistoryEntry(url, input, useCount = 3) {
  await PlacesTestUtils.addVisits({
    uri: url,
    transition: lazy.PlacesUtils.history.TRANSITIONS.TYPED,
  });
  for (let i = 0; i < useCount; i++) {
    await lazy.UrlbarUtils.addToInputHistory(url, input);
  }
}

/**
 * Waits for the Smartbar to autofill an adaptive URL, then opens its input
 * context menu and activates an item.
 *
 * @param {MozBrowser} browser
 * @param {string} anonid - The context menu item's anonid
 */
async function triggerContextMenuCommand(browser, anonid) {
  await SpecialPowers.spawn(browser, [anonid], async itemAnonid => {
    const aiWindowElement = content.document.querySelector("ai-window");
    const smartbar = aiWindowElement.smartbar;
    const menupopup = content.EditContextMenu.popup;

    await ContentTaskUtils.waitForCondition(
      () => smartbar._resultForCurrentValue?.autofill?.type === "adaptive_url",
      "Wait for adaptive_url autofill heuristic"
    );

    // Mirror UrlbarTestUtils.activateContextMenuItem: open the popup with a
    // real contextmenu event so popupshowing visibility logic runs, then
    // activate the item the same way a click would.
    const popupShown = ContentTaskUtils.waitForEvent(menupopup, "popupshown");
    EventUtils.synthesizeMouseAtCenter(
      smartbar.inputField,
      { type: "contextmenu", button: 2 },
      content
    );
    await popupShown;
    // On Mac sometimes the menuitems are not ready.
    await new Promise(content.requestAnimationFrame);
    await ContentTaskUtils.waitForCondition(
      () => menupopup.state === "open",
      "Wait for context menu to be fully open"
    );

    const item = menupopup.querySelector(`[anonid="${itemAnonid}"]`);
    menupopup.activateItem(item);
  });
}

/**
 * @param {number} originId - The moz_origins row id
 * @returns {Promise<?number>} The origin's block_pages_until_ms
 */
function getBlockPagesUntil(originId) {
  return PlacesTestUtils.getDatabaseValue(
    "moz_origins",
    "block_pages_until_ms",
    { id: originId }
  );
}
