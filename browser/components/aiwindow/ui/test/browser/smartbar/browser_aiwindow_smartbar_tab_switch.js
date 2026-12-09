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

describe("Smartbar switch-to-tab result", () => {
  const page = useSharedAIWindow();
  let chatBrowser;

  beforeEach(async () => {
    chatBrowser = page.browser;
    await page.openTab(TEST_URL, { background: true });
  });

  it("renders the switch-tab chiclet", async () => {
    await promiseSmartbarSuggestionsOpen(chatBrowser, () =>
      typeInSmartbar(chatBrowser, "example.com")
    );

    const { smartbar } = page;
    const switchTabRow = await waitForChange(
      smartbar,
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
