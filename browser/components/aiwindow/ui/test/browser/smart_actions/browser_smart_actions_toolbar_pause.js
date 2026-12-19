/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const { SmartActionsToolbar } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/SmartActionsToolbar.sys.mjs"
);

const BLOCKED_UNTIL_PREF =
  "browser.smartwindow.conversationStarters.blockedUntil";

// The pref holds epoch seconds.
function secondsFromNow(ms) {
  return Math.ceil((Date.now() + ms) / 1000);
}

/**
 * @param {ChromeWindow} win
 * @param {string} reason - Why the toolbar didn't ask, as debugDetails says.
 * @returns {boolean} Whether the toolbar skipped asking for that reason.
 */
function skipped(win, reason) {
  return SmartActionsToolbar.debugDetails(win).request?.skipped == reason;
}

describe("Smart actions toolbar pauses", () => {
  const page = useToolbarWindow();
  usePrefs([[BLOCKED_UNTIL_PREF, 0]]);

  describe("when set to ask on its own", () => {
    usePrefs([
      [AUTO_SUGGEST_PREF, true],
      ["browser.smartwindow.actionsToolbar.refreshDelayMs", 0],
    ]);

    it("asks about a page that looks sensitive only when clicked", async () => {
      const engines = page.engine.createEngine.callCount;
      await loadInTab(page.tab, `${PAGE_URL}?diagnosis-${++pageCount}`);

      const button = await waitForSuggestButton(
        page.win,
        "smart-actions-suggest-sensitive"
      );
      Assert.ok(skipped(page.win, "sensitive"), "It didn't ask on its own");
      Assert.equal(
        page.engine.createEngine.callCount,
        engines,
        "No model request is sent on its own"
      );

      button.click();
      const { respond } = await page.engine.captureRequest({ purpose: "chat" });
      respond(chatActions(SUGGESTION));
      await waitForToolbar(
        page.win,
        () => suggestionLabels(page.win).includes(SUGGESTION),
        "Waiting for the suggestion asked for"
      );
    });

    it("asks on its own once a pause ends", async () => {
      Services.prefs.setIntPref(BLOCKED_UNTIL_PREF, secondsFromNow(60_000));
      await loadInTab(page.tab, newPageUrl());
      await waitForSuggestButton(page.win, "smart-actions-suggest-paused");

      Services.prefs.setIntPref(BLOCKED_UNTIL_PREF, 0);

      const { respond } = await page.engine.captureRequest({ purpose: "chat" });
      respond(chatActions(SUGGESTION));
      await waitForToolbar(
        page.win,
        () => suggestionLabels(page.win).includes(SUGGESTION),
        "Waiting for the suggestion asked for on its own"
      );
    });
  });

  describe("with a prompt listing the other open tabs", () => {
    usePrefs([customPrompt("Tabs:\n{open_tabs}")]);

    it("leaves out the tabs that look sensitive", async () => {
      const { gBrowser } = page.win;
      const sensitive = await BrowserTestUtils.openNewForegroundTab(
        gBrowser,
        `${PAGE_URL}?diagnosis-${++pageCount}`
      );
      const other = await BrowserTestUtils.openNewForegroundTab(
        gBrowser,
        OTHER_URL
      );
      onTestFinished(() => {
        BrowserTestUtils.removeTab(sensitive);
        BrowserTestUtils.removeTab(other);
      });
      gBrowser.selectedTab = page.tab;
      await loadInTab(page.tab, newPageUrl());

      const { content } = await askForSuggestions(page);

      const listed = gBrowser.tabs.filter(
        tab =>
          tab != page.tab &&
          tab != sensitive &&
          /^https?:/.test(tab.linkedBrowser.currentURI.spec)
      );
      Assert.equal(
        content.split("\n").filter(line => line.startsWith("- ")).length,
        listed.length,
        "Lists the other tabs except the sensitive one"
      );
    });
  });

  it("pauses the focused button after a 429 until Retry-After passes", async () => {
    const { win } = page;
    await loadInTab(page.tab, newPageUrl());
    const ask = await waitForSuggestButton(win);
    await SimpleTest.promiseFocus(win);
    await ask.updateComplete;
    ask.focus();
    await TestUtils.waitForCondition(
      () => win.document.activeElement === ask,
      "The Ask button has keyboard focus"
    );
    EventUtils.synthesizeKey("KEY_Enter", {}, win);
    const { reject } = await page.engine.captureRequest({ purpose: "chat" });
    Assert.equal(
      page.engine.createEngine.lastCall.args[0].maxRetries,
      0,
      "The client doesn't retry the request itself"
    );
    const blocked = TestUtils.waitForPrefChange(BLOCKED_UNTIL_PREF);

    reject(Object.assign(new Error("429"), { status: 429, retryAfter: "60" }));
    await blocked;

    const paused = await waitForSuggestButton(
      win,
      "smart-actions-suggest-paused"
    );
    Assert.equal(paused, ask, "The Ask button shows Paused after the 429");
    Assert.equal(
      paused.ariaDisabled,
      "true",
      "The paused button reads as unavailable"
    );
    Assert.equal(
      win.document.activeElement,
      paused,
      "The paused button keeps the focus"
    );

    Services.prefs.setIntPref(BLOCKED_UNTIL_PREF, secondsFromNow(1000));
    const retry = await waitForSuggestButton(
      win,
      "smart-actions-suggest-error"
    );

    Assert.equal(
      retry,
      paused,
      "The same button recovers when Retry-After ends"
    );
    Assert.equal(
      retry.ariaDisabled,
      null,
      "Retry is enabled again on the same page"
    );
    retry.click();
    const { respond } = await page.engine.captureRequest({ purpose: "chat" });
    respond(chatActions(SUGGESTION));
    await waitForToolbar(
      win,
      () => suggestionLabels(win).includes(SUGGESTION),
      "Waiting for a suggestion after Retry-After"
    );
  });

  it("pauses new pages during Retry-After and keeps cached actions available", async () => {
    const { win } = page;
    const url = newPageUrl();
    await loadInTab(page.tab, url);
    await respondWithSuggestion(page);
    const engines = page.engine.createEngine.callCount;
    await loadInTab(page.tab, newPageUrl());
    await waitForSuggestButton(win);

    Services.prefs.setIntPref(BLOCKED_UNTIL_PREF, secondsFromNow(60_000));

    const paused = await waitForSuggestButton(
      win,
      "smart-actions-suggest-paused"
    );
    Assert.equal(
      paused.ariaDisabled,
      "true",
      "The new page shows Paused without an Ask"
    );

    await loadInTab(page.tab, url);

    const cached = await waitForToolbar(
      win,
      () => suggestionButtons(win).find(button => button.label === SUGGESTION),
      "Waiting for the cached suggestion"
    );
    Assert.ok(!cached.disabled, "The cached action remains available");
    Assert.equal(
      page.engine.createEngine.callCount,
      engines,
      "No model request is sent within Retry-After"
    );
  });
});

describe("Smart actions toolbar in a new window", () => {
  const page = useAIWindowPerTest({
    engine: true,
    prefs: [
      [AUTO_SUGGEST_PREF, true],
      ["browser.smartwindow.actionsToolbar.refreshDelayMs", 0],
    ],
  });

  it("shows one button for the first page it doesn't ask about", async () => {
    await loadInTab(
      page.win.gBrowser.selectedTab,
      `${PAGE_URL}?diagnosis-${++pageCount}`
    );

    await waitForSuggestButton(page.win, "smart-actions-suggest-sensitive");
    Assert.deepEqual(
      toolbarIds(page.win),
      ["smart-actions-suggest-sensitive"],
      "The button asking replaces the loading one"
    );
  });
});
