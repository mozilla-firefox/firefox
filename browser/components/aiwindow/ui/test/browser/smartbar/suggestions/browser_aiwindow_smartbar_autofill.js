/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests the Smartbar autofill suffix and highlight behavior.
 */

"use strict";

const PREFIX = "exa";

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
});

describe("Smartbar autofill", () => {
  const page = useSharedAIWindow();
  let browser;

  beforeEach(async () => {
    browser = page.browser;
  });

  it("selects the autofilled suffix of a typed prefix", async () => {
    await typeInSmartbar(browser, PREFIX);

    checkAutofilledSuffix(browser);
  });

  it("reapplies the suffix after typing its next character", async () => {
    await typeInSmartbar(browser, PREFIX);
    const autofilledValue = checkAutofilledSuffix(browser);
    const nextChar = autofilledValue[PREFIX.length];
    const typedValue = `${PREFIX}${nextChar}`;

    await typeInSmartbar(browser, nextChar);

    await SpecialPowers.spawn(
      browser,
      [autofilledValue, typedValue],
      async (autofilled, typed) => {
        const aiWindow = content.document.querySelector("ai-window");
        const smartbar = aiWindow.smartbar;

        Assert.deepEqual(
          [smartbar.value, smartbar.selectionStart, smartbar.selectionEnd],
          [autofilled, typed.length, autofilled.length],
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
 * Checks the Smartbar autofilled "example.com/" and selected its suffix.
 *
 * @param {MozBrowser} browser - The browser element
 * @returns {string} The autofilled Smartbar value
 */
function checkAutofilledSuffix(browser) {
  const { smartbar } = AIWindowUI.findAiWindow(browser);
  Assert.deepEqual(
    [smartbar.value, smartbar.selectionStart, smartbar.selectionEnd],
    ["example.com/", PREFIX.length, "example.com/".length],
    "Autofill suffix is correctly set and highlighted"
  );
  return smartbar.value;
}
