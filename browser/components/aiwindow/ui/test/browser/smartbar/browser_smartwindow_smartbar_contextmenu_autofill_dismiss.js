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

useFilePrefs([
  ["browser.urlbar.autoFill", true],
  ["browser.urlbar.autoFill.adaptiveHistory.enabled", true],
  ["browser.urlbar.autoFill.adaptiveHistory.minCharsThreshold", 0],
  ["browser.urlbar.autoFill.adaptiveHistory.useCountThreshold", 0],
  ["browser.urlbar.suggest.quicksuggest.sponsored", false],
  ["browser.urlbar.suggest.quicksuggest.nonsponsored", false],
]);

add_setup(async function () {
  registerCleanupFunction(async () => {
    await lazy.PlacesUtils.history.clear();
    await lazy.PlacesUtils.bookmarks.eraseEverything();
  });
});

describe("Smartbar context menu on an adaptive autofill", () => {
  let browser;

  beforeEach(async () => {
    await lazy.PlacesUtils.history.clear();
    await addAdaptiveHistoryEntry(ADAPTIVE_URL, ADAPTIVE_INPUT);
  });

  afterEach(async () => {
    await lazy.PlacesUtils.history.clear();
  });

  const page = useSharedAIWindow();

  beforeEach(async () => {
    browser = page.browser;
    await typeInSmartbar(browser, SEARCH_STRING);
  });

  it("blocks the autofilled page when Dismiss is picked", async () => {
    await triggerContextMenuCommand(browser, "urlbar-input-dismiss-autofill");

    const originId = await PlacesTestUtils.getDatabaseValue(
      "moz_places",
      "origin_id",
      { url: ADAPTIVE_URL }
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
  const { smartbar } = await AIWindowUI.waitForAiWindowReady(browser);
  const win = browser.contentWindow;
  const menupopup = win.EditContextMenu.popup;
  Assert.equal(
    smartbar._resultForCurrentValue?.autofill?.type,
    "adaptive_url",
    "The current query returned an adaptive URL heuristic"
  );

  // A real contextmenu event runs the popupshowing logic that enables items.
  const popupShown = BrowserTestUtils.waitForEvent(menupopup, "popupshown");
  EventUtils.synthesizeMouseAtCenter(
    smartbar.inputField,
    { type: "contextmenu", button: 2 },
    win
  );
  await popupShown;

  const refreshed = Promise.withResolvers();
  const listener = {
    onQueryStarted(context) {
      if (context.searchString === SEARCH_STRING && !context.allowAutofill) {
        refreshed.resolve();
      }
    },
  };
  smartbar.controller.addListener(listener);
  onTestFinished(() => smartbar.controller.removeListener(listener));
  const item = await waitForChange(
    menupopup,
    () => {
      const command = menupopup.querySelector('[anonid="' + anonid + '"]');
      return command && !command.hidden && !command.disabled && command;
    },
    "The requested autofill menu command is enabled"
  );
  item.doCommand();
  menupopup.hidePopup();
  await refreshed.promise;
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
