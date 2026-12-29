/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests that the smart cursor is not shown for selected text in the smartbar.
 */

"use strict";

const { GenAI } = ChromeUtils.importESModule(
  "moz-src:///browser/components/genai/GenAI.sys.mjs"
);

useFilePrefs([
  ["browser.ml.chat.shortcuts.smartwindow", true],
  ["browser.ml.chat.shortcuts.debounce", 0],
]);

describe("Smartbar text selection", () => {
  const page = useSharedAIWindow();
  let browser;

  beforeEach(() => {
    browser = page.browser;
  });

  it("does not show the smart cursor", async () => {
    await promiseSmartbarSuggestionsOpen(browser, () =>
      typeInSmartbar(browser, "tell me a random fact")
    );
    const spy = sinon.spy(GenAI, "handleShortcutsMessage");
    onTestFinished(() => spy.restore());

    await SpecialPowers.spawn(browser, [], async () => {
      const smartbar = content.document.querySelector("ai-window").smartbar;
      const input =
        smartbar.inputField.shadowRoot.querySelector("[contenteditable]");
      const y = input.getBoundingClientRect().height / 2;
      EventUtils.synthesizeMouse(input, 5, y, { type: "mousedown" }, content);
      EventUtils.synthesizeMouse(input, 200, y, { type: "mousemove" }, content);
      EventUtils.synthesizeMouse(input, 200, y, { type: "mouseup" }, content);
    });

    await TestUtils.waitForCondition(() => spy.callCount, "shortcut");
    Assert.equal(
      page.win.document.getElementById("selection-shortcut-action-panel").state,
      "closed",
      "Smart cursor does not show for selection"
    );
  });
});
