/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const isWindows = AppConstants.platform == "win";

let win;

add_setup(async function () {
  win = await withMockedEngines(openSharedAIWindow);
});

describe("Smartbar keyboard navigation", () => {
  let browser;

  beforeEach(async () => {
    await openOnlyAIWindowTab(win);
    browser = win.gBrowser.selectedBrowser;
  });

  describe("on the full page", () => {
    it("moves the cursor with the horizontal arrows", async () => {
      await typeInSmartbar(browser, "abc");
      await setSmartbarCursor(browser, 0);

      await BrowserTestUtils.synthesizeKey("KEY_ArrowRight", {}, browser);

      is(
        await getSelectionStart(browser),
        1,
        "ArrowRight moves cursor forward by one"
      );

      await BrowserTestUtils.synthesizeKey("KEY_ArrowLeft", {}, browser);

      is(
        await getSelectionStart(browser),
        0,
        "ArrowLeft moves cursor back by one"
      );
    });

    it("moves the cursor between lines with the vertical arrows", async () => {
      await setTwoLineSmartbarValue(browser);

      // TODO(bug 2022453): On Windows, ArrowDown/Up open suggestions instead of
      // moving the cursor between lines but probably should be cross platform.
      await BrowserTestUtils.synthesizeKey("KEY_ArrowDown", {}, browser);

      Assert.greaterOrEqual(
        await getSelectionStart(browser),
        isWindows ? 3 : 7,
        "ArrowDown moves to second line"
      );

      await BrowserTestUtils.synthesizeKey("KEY_ArrowUp", {}, browser);

      Assert.less(
        await getSelectionStart(browser),
        7,
        "ArrowUp moves to first line"
      );
    });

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

    beforeEach(async () => {
      ({ sidebarBrowser } = await openAIWindowSidebar(win));
    });

    afterEach(() => {
      AIWindowUI.closeSidebar(win);
      sidebarBrowser = null;
    });

    it("moves the cursor with the horizontal arrows", async () => {
      await typeInSmartbar(sidebarBrowser, "abc");
      await setSmartbarCursor(sidebarBrowser, 0);

      await BrowserTestUtils.synthesizeKey(
        "KEY_ArrowRight",
        {},
        sidebarBrowser
      );

      is(
        await getSelectionStart(sidebarBrowser),
        1,
        "ArrowRight moves cursor forward by one"
      );

      await BrowserTestUtils.synthesizeKey("KEY_ArrowLeft", {}, sidebarBrowser);

      is(
        await getSelectionStart(sidebarBrowser),
        0,
        "ArrowLeft moves cursor back by one"
      );
    });

    it("moves the cursor between lines with the vertical arrows", async () => {
      await setTwoLineSmartbarValue(sidebarBrowser);

      // TODO(bug 2022453): On Windows, ArrowDown/Up open suggestions instead of
      // moving the cursor between lines but probably should be cross platform.
      await BrowserTestUtils.synthesizeKey("KEY_ArrowDown", {}, sidebarBrowser);

      Assert.greaterOrEqual(
        await getSelectionStart(sidebarBrowser),
        isWindows ? 3 : 7,
        "ArrowDown moves to second line"
      );

      await BrowserTestUtils.synthesizeKey("KEY_ArrowUp", {}, sidebarBrowser);

      Assert.less(
        await getSelectionStart(sidebarBrowser),
        7,
        "ArrowUp moves to first line"
      );
    });
  });
});

/**
 * @param {MozBrowser} browser - The browser hosting the Smartbar
 * @returns {Promise<number>} The Smartbar input's selection start
 */
async function getSelectionStart(browser) {
  return SpecialPowers.spawn(browser, [], async () => {
    const aiWindowElement = content.document.querySelector("ai-window");
    const smartbar = await ContentTaskUtils.waitForCondition(
      () => aiWindowElement.smartbar,
      "Wait for Smartbar to be rendered"
    );
    return smartbar.inputField.selectionStart;
  });
}

/**
 * Collapses the Smartbar input's selection to an offset.
 *
 * @param {MozBrowser} browser - The browser hosting the Smartbar
 * @param {number} offset - The cursor position
 */
async function setSmartbarCursor(browser, offset) {
  await SpecialPowers.spawn(browser, [offset], async cursor => {
    const aiWindowElement = content.document.querySelector("ai-window");
    const smartbar = await ContentTaskUtils.waitForCondition(
      () => aiWindowElement?.smartbar,
      "Wait for Smartbar to be rendered"
    );
    smartbar.inputField.setSelectionRange(cursor, cursor);
  });
}

/**
 * Focuses the Smartbar, sets it to two lines, which typing can't enter, and
 * puts the cursor on the first line.
 *
 * @param {MozBrowser} browser - The browser hosting the Smartbar
 */
async function setTwoLineSmartbarValue(browser) {
  await SpecialPowers.spawn(browser, [], async () => {
    const aiWindowElement = content.document.querySelector("ai-window");
    const smartbar = await ContentTaskUtils.waitForCondition(
      () => aiWindowElement?.smartbar,
      "Wait for Smartbar to be rendered"
    );
    smartbar.inputField.focus();
    await ContentTaskUtils.waitForCondition(
      () => smartbar.matches(":focus-within"),
      "Wait for the Smartbar to receive focus"
    );

    smartbar.inputField.value = "Line 1\nLine 2";
    await new Promise(r => content.requestAnimationFrame(r));
    smartbar.inputField.setSelectionRange(3, 3);
  });
}
