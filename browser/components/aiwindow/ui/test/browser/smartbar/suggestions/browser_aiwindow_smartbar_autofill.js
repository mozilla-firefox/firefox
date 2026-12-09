/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests the Smartbar autofill suffix and highlight behavior.
 */

"use strict";

const PREFIX = "exa";

let win;

add_setup(async function () {
  await PlacesTestUtils.addVisits([
    {
      url: "https://example.com/",
      transition: PlacesUtils.history.TRANSITION_TYPED,
    },
    {
      url: "https://test.com/",
      transition: PlacesUtils.history.TRANSITION_TYPED,
    },
  ]);
  registerCleanupFunction(async () => {
    await PlacesUtils.history.clear();
  });

  win = await withMockedEngines(openSharedAIWindow);
});

describe("Smartbar autofill", () => {
  let browser;

  beforeEach(async () => {
    await openOnlyAIWindowTab(win);
    browser = win.gBrowser.selectedBrowser;
  });

  it("selects the autofilled suffix of a typed prefix", async () => {
    await typeInSmartbar(browser, PREFIX);

    await waitForAutofill(browser);
  });

  it("reapplies the suffix after typing its next character", async () => {
    await typeInSmartbar(browser, PREFIX);
    const autofilledValue = await waitForAutofill(browser);
    const nextChar = autofilledValue[PREFIX.length];
    const typedValue = `${PREFIX}${nextChar}`;

    await typeInSmartbar(browser, nextChar);

    await SpecialPowers.spawn(
      browser,
      [autofilledValue, typedValue],
      async (autofilled, typed) => {
        const aiWindow = content.document.querySelector("ai-window");
        const smartbar = aiWindow.smartbar;

        await ContentTaskUtils.waitForCondition(
          () =>
            smartbar.value === autofilled &&
            smartbar.selectionStart === typed.length &&
            smartbar.selectionEnd === autofilled.length,
          "Autofill suffix is correctly set and highlighted"
        );

        const queryContext = await smartbar.lastQueryContextPromise;
        Assert.equal(
          queryContext.searchString,
          typed,
          "Query matches the typed prefix and not the autofilled value"
        );
        Assert.equal(
          smartbar.overrideValue,
          typed,
          "overrideValue matches the typed prefix and not the autofilled value"
        );
      }
    );
  });
});

/**
 * Waits for the Smartbar to autofill "example.com/" after the typed PREFIX
 * and select the autofilled suffix.
 *
 * @param {MozBrowser} browser - The browser element
 * @returns {Promise<string>} The autofilled Smartbar value
 */
function waitForAutofill(browser) {
  return SpecialPowers.spawn(browser, [PREFIX], async typedPrefix => {
    const aiWindow = content.document.querySelector("ai-window");
    const smartbar = aiWindow.smartbar;

    await ContentTaskUtils.waitForCondition(
      () =>
        smartbar.value === "example.com/" &&
        smartbar.selectionStart === typedPrefix.length &&
        smartbar.selectionEnd === smartbar.value.length,
      "Autofill suffix is correctly set and highlighted"
    );
    return smartbar.value;
  });
}
