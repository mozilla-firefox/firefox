/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests for how the Smartbar mentions panel and the suggestions view coexist:
 * the suggestions view closes when the mentions panel opens, and comes back
 * once the @ trigger or the inline mention is gone.
 */

"use strict";

let win;

add_setup(async function () {
  await stubMentionSearch();
  win = await openSharedAIWindow();
});

describe("Smartbar suggestions with mentions", () => {
  let browser;

  beforeEach(async () => {
    await openOnlySmartbarTab(win);
    browser = win.gBrowser.selectedBrowser;
  });

  it("closes the suggestions view when the mentions panel opens", async () => {
    await promiseSmartbarSuggestionsOpen(browser, () =>
      typeInSmartbar(browser, "test")
    );

    await typeInSmartbar(browser, " @");

    await waitForMentionsOpen(browser);
    await promiseSmartbarSuggestionsClose(browser);
    Assert.ok(
      !(await isSmartbarSuggestionsOpen(browser)),
      "The suggestions view is closed"
    );
  });

  it("reopens the suggestions view once the @ trigger is removed", async () => {
    await typeInSmartbar(browser, "test @");
    await waitForMentionsOpen(browser);
    await promiseSmartbarSuggestionsClose(browser);

    await promiseSmartbarSuggestionsOpen(browser, () =>
      BrowserTestUtils.synthesizeKey("KEY_Backspace", {}, browser)
    );

    Assert.ok(
      await isSmartbarSuggestionsOpen(browser),
      "The suggestions view is open"
    );
  });

  it("keeps the suggestions view closed while an inline mention exists", async () => {
    await insertInlineMention(browser);

    await typeInSmartbar(browser, " test query");

    await promiseSmartbarSuggestionsClose(browser);
    Assert.ok(
      !(await isSmartbarSuggestionsOpen(browser)),
      "The suggestions view is closed"
    );
  });

  it("shows the suggestions view once the inline mention is removed", async () => {
    await typeInSmartbar(browser, "test @");
    await waitForMentionsOpen(browser);
    await selectFirstMentionPanelItem(browser);
    await waitForMentionInserted(browser);
    // Deletes the space inserted after the mention.
    await BrowserTestUtils.synthesizeKey("KEY_Backspace", {}, browser);

    await promiseSmartbarSuggestionsOpen(browser, () =>
      BrowserTestUtils.synthesizeKey("KEY_Backspace", {}, browser)
    );

    Assert.ok(
      await isSmartbarSuggestionsOpen(browser),
      "The suggestions view is open"
    );
  });
});

/**
 * @param {MozBrowser} browser
 * @returns {Promise<boolean>} Whether the Smartbar suggestions view is open.
 */
function isSmartbarSuggestionsOpen(browser) {
  return SpecialPowers.spawn(
    browser,
    [],
    () => content.document.querySelector("ai-window").smartbar.view.isOpen
  );
}
