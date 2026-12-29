/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const isWindows = AppConstants.platform == "win";

describe("Smartbar keyboard navigation", () => {
  const page = useSharedAIWindow();

  describe("on the full page", () => {
    let browser;
    let inputField;

    beforeEach(() => {
      browser = page.browser;
      ({ inputField } = page.smartbar);
    });

    it("moves the cursor one character to the right", () =>
      assertHorizontalArrowMovement(browser, inputField, "KEY_ArrowRight", 3));

    it("moves the cursor one character to the left", () =>
      assertHorizontalArrowMovement(browser, inputField, "KEY_ArrowLeft", 1));

    it("moves the cursor between lines with the vertical arrows", () =>
      assertVerticalArrowMovement(browser, inputField));

    it("doesn't insert a space that activates the selected element", async () => {
      await promiseSmartbarSuggestionsOpen(browser, () =>
        typeInSmartbar(browser, "hello")
      );

      await SpecialPowers.spawn(browser, [], async () => {
        const aiWindowElement = content.document.querySelector("ai-window");
        const smartbar = aiWindowElement.smartbar;

        // Stub the view to claim SPACE should activate the selected element.
        // This isolates SmartbarInput's _on_beforeinput from result-menu wiring.
        const originalFn = smartbar.view.shouldSpaceActivateSelectedElement;
        smartbar.view.shouldSpaceActivateSelectedElement = () => true;
        const before = smartbar.inputField.value;
        const event = new content.InputEvent("beforeinput", {
          bubbles: true,
          cancelable: true,
          data: " ",
          inputType: "insertText",
        });

        smartbar.inputField.dispatchEvent(event);

        Assert.ok(
          event.defaultPrevented,
          "SPACE beforeinput should be prevented when view says to activate selected element"
        );
        Assert.equal(
          smartbar.inputField.value,
          before,
          "Input value should not grow when SPACE is intercepted"
        );

        smartbar.view.shouldSpaceActivateSelectedElement = originalFn;
      });
    });
  });

  describe("in the sidebar", () => {
    let sidebarBrowser;
    let inputField;

    beforeEach(async () => {
      ({ sidebarBrowser } = await page.openSidebar());
      const { smartbar } =
        await AIWindowUI.waitForAiWindowReady(sidebarBrowser);
      ({ inputField } = smartbar);
    });

    it("moves the cursor one character to the right", () =>
      assertHorizontalArrowMovement(
        sidebarBrowser,
        inputField,
        "KEY_ArrowRight",
        3
      ));

    it("moves the cursor one character to the left", () =>
      assertHorizontalArrowMovement(
        sidebarBrowser,
        inputField,
        "KEY_ArrowLeft",
        1
      ));

    it("moves the cursor between lines with the vertical arrows", () =>
      assertVerticalArrowMovement(sidebarBrowser, inputField));
  });
});

/**
 * @param {MozBrowser} browser - The browser hosting the Smartbar.
 * @param {Element} inputField - Its editor.
 * @param {string} key - The arrow key to synthesize.
 * @param {number} expectedOffset - The resulting caret offset.
 */
async function assertHorizontalArrowMovement(
  browser,
  inputField,
  key,
  expectedOffset
) {
  await typeInSmartbar(browser, "abcd");
  inputField.setSelectionRange(2, 2);

  await pressArrow(browser, inputField, key);
  Assert.equal(
    inputField.selectionStart,
    expectedOffset,
    "The caret moved one character"
  );
}

/**
 * Sets two lines directly because typing can't enter a line break.
 *
 * @param {MozBrowser} browser - The browser hosting the Smartbar.
 * @param {Element} inputField - Its editor.
 */
async function assertVerticalArrowMovement(browser, inputField) {
  await typeInSmartbar(browser, "Line 1");
  AIWindowUI.findAiWindow(browser).smartbar.view.close();
  inputField.value = "Line 1\nLine 2";
  inputField.setSelectionRange(3, 3);

  // TODO(bug 2022453): On Windows, the vertical arrows can open suggestions
  // without moving the cursor between lines.
  await pressArrow(browser, inputField, "KEY_ArrowDown", !isWindows);
  Assert.greaterOrEqual(
    inputField.selectionStart,
    isWindows ? 3 : 7,
    "ArrowDown moves to second line"
  );

  await pressArrow(browser, inputField, "KEY_ArrowUp", !isWindows);
  Assert.less(inputField.selectionStart, 7, "ArrowUp moves to first line");
}

/**
 * @param {MozBrowser} browser - The browser hosting the Smartbar.
 * @param {Element} inputField - Its editor.
 * @param {string} key - The arrow key to synthesize.
 * @param {boolean} [waitForMove] - Whether the caret must change position.
 */
async function pressArrow(browser, inputField, key, waitForMove = true) {
  const previous = inputField.selectionStart;
  const moved = waitForMove
    ? BrowserTestUtils.waitForEvent(
        inputField,
        "selectionchange",
        false,
        () => inputField.selectionStart !== previous,
        true
      )
    : null;
  await BrowserTestUtils.synthesizeKey(key, {}, browser);
  await moved;
}
