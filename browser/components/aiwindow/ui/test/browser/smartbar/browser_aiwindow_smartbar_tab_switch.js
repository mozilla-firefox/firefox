/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Regression test for the AI Window smartbar's TAB_SWITCH chiclet.
 *
 * The smartbar lives in the AI Window's content document, whose window has no
 * `gBrowser`. Typing a query that matches an open tab must still render the
 * switch-to-tab chiclet, which means UrlbarView has to read `gBrowser` off the
 * chrome window via `this.input.browserWindow`.
 */

"use strict";

const TEST_URL = "https://example.com/";

let win;

add_setup(async function () {
  win = await openSharedAIWindow();
});

describe("Smartbar switch-to-tab result", () => {
  let chatBrowser;
  let openedTab;

  beforeEach(async () => {
    await openOnlyAIWindowTab(win);
    chatBrowser = win.gBrowser.selectedBrowser;
    openedTab = BrowserTestUtils.addTab(win.gBrowser, TEST_URL);
    await BrowserTestUtils.browserLoaded(
      openedTab.linkedBrowser,
      false,
      TEST_URL
    );
  });

  afterEach(() => {
    if (openedTab) {
      BrowserTestUtils.removeTab(openedTab, { skipSessionStore: true });
      openedTab = null;
    }
  });

  it("renders the switch-tab chiclet", async () => {
    await promiseSmartbarSuggestionsOpen(chatBrowser, () =>
      typeInSmartbar(chatBrowser, "example.com")
    );

    await SpecialPowers.spawn(chatBrowser, [], async () => {
      const smartbar = content.document.querySelector("ai-window").smartbar;
      const switchTabRow = await ContentTaskUtils.waitForCondition(
        () => smartbar.querySelector('.urlbarView-row[type="switchtab"]'),
        "Wait for switch-tab row to render"
      );

      const actionNode = switchTabRow.querySelector(".urlbarView-action");
      Assert.equal(
        actionNode?.dataset.l10nId,
        "urlbar-result-action-switch-tab",
        "Switch-tab action chiclet renders with the correct l10n label"
      );
    });
  });
});
