/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests keyboard focus moving between the Smartbar suggestions and its action
 * buttons.
 */

"use strict";

let win;

add_setup(async function () {
  win = await withMockedEngines(openSharedAIWindow);
});

describe("Smartbar action button keyboard navigation", () => {
  let browser;

  beforeEach(async () => {
    await openOnlyAIWindowTab(win);
    browser = win.gBrowser.selectedBrowser;
  });

  describe("with the suggestions open", () => {
    beforeEach(async () => {
      await promiseSmartbarSuggestionsOpen(browser, () =>
        typeInSmartbar(browser, "hello")
      );
    });

    it("keeps the suggestions open while focus is in the input-cta dropdown", async () => {
      const { viewOpenBeforeMove, viewOpenAfterMove } =
        await SpecialPowers.spawn(browser, [], async () => {
          const aiWindowElement = content.document.querySelector("ai-window");
          const smartbar = await ContentTaskUtils.waitForCondition(
            () => aiWindowElement.smartbar,
            "Wait for Smartbar"
          );
          const inputCta = smartbar.querySelector("input-cta");
          const mozButton = inputCta.shadowRoot.querySelector("moz-button");
          const chevron = await ContentTaskUtils.waitForCondition(
            () => mozButton.shadowRoot.querySelector("#chevron-button"),
            "Wait for chevron button"
          );
          const panelList = inputCta.shadowRoot.querySelector("panel-list");
          const panelShown = new Promise(resolve =>
            panelList.addEventListener("shown", resolve, { once: true })
          );
          chevron.click();
          await panelShown;
          const isOpenBeforeMove = smartbar.hasAttribute("open");

          inputCta.focus();

          // The Smartbar's blur handler closes the view synchronously.
          await ContentTaskUtils.waitForCondition(
            () => inputCta.matches(":focus-within"),
            "Wait for focus to move into input-cta"
          );
          return {
            viewOpenBeforeMove: isOpenBeforeMove,
            viewOpenAfterMove: smartbar.hasAttribute("open"),
          };
        });

      ok(
        viewOpenBeforeMove,
        "Suggestions view should be open when input-cta dropdown is open"
      );
      ok(
        viewOpenAfterMove,
        "Suggestions view should stay open after focus moves into input-cta dropdown"
      );
    });

    it("moves focus from the last result to the action buttons on Tab", async () => {
      // Pre-select the last suggestion so a single Tab triggers the transition.
      await selectLastSelectableElement(browser);

      await BrowserTestUtils.synthesizeKey("KEY_Tab", {}, browser);

      await SpecialPowers.spawn(browser, [], async () => {
        const smartbar = content.document.querySelector("ai-window").smartbar;
        Assert.ok(
          smartbar.hasAttribute("open"),
          "Suggestions view should stay open when focus moves to action buttons"
        );
      });
      await waitForFocusChain(
        browser,
        chain => chain.some(el => el.localName === "context-icon-button"),
        "Tab past the last suggestion should focus the context-icon-button"
      );
    });

    it("wraps from the last action button to the first result on Tab", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        content.document
          .querySelector("ai-window")
          .smartbar.focusLastActionButton();
      });

      // Tab through any remaining focusables inside the last action button
      // (e.g. an input-cta split-button chevron) until focus wraps back into
      // the result list.
      for (let i = 0; i < 5; i++) {
        const wrapped = await SpecialPowers.spawn(browser, [], async () => {
          const smartbar = content.document.querySelector("ai-window").smartbar;
          return smartbar.view.selectedRowIndex === 0;
        });
        if (wrapped) {
          break;
        }
        await BrowserTestUtils.synthesizeKey("KEY_Tab", {}, browser);
      }

      await SpecialPowers.spawn(browser, [], async () => {
        const smartbar = content.document.querySelector("ai-window").smartbar;
        Assert.equal(
          smartbar.view.selectedRowIndex,
          0,
          "Tab past the last action button should wrap to the first result"
        );
        Assert.ok(
          smartbar.hasAttribute("open"),
          "Suggestions view should still be open after wrapping back to results"
        );
      });
    });

    it("wraps from the first action button to the last result on Shift+Tab", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        content.document
          .querySelector("ai-window")
          .smartbar.focusFirstActionButton();
      });

      await BrowserTestUtils.synthesizeKey(
        "KEY_Tab",
        { shiftKey: true },
        browser
      );

      await SpecialPowers.spawn(browser, [], async () => {
        const smartbar = content.document.querySelector("ai-window").smartbar;
        const lastIndex = smartbar.view.visibleRowCount - 1;
        await ContentTaskUtils.waitForCondition(
          () => smartbar.view.selectedRowIndex === lastIndex,
          "Shift+Tab from first action button should wrap to last result"
        );
        Assert.ok(
          smartbar.hasAttribute("open"),
          "Suggestions view should still be open after wrapping back to results"
        );
      });
    });

    it("skips a disabled first action button on Tab", async () => {
      await SpecialPowers.spawn(browser, [], async () => {
        // Disable the first button so Tab should skip past it.
        content.document
          .querySelector("ai-window")
          .smartbar.querySelector("context-icon-button").disabled = true;
      });
      await selectLastSelectableElement(browser);

      await BrowserTestUtils.synthesizeKey("KEY_Tab", {}, browser);

      await waitForFocusChain(
        browser,
        chain =>
          !chain.some(el => el.localName === "context-icon-button") &&
          chain.some(el =>
            ["memories-icon-button", "input-cta"].includes(el.localName)
          ),
        "Tab should skip the disabled context-icon-button and focus a later action button"
      );
    });

    it("lands on the chevron from the first result on Shift+Tab", async () => {
      // Pre-select the first suggestion so Shift+Tab triggers the wrap.
      await SpecialPowers.spawn(browser, [], async () => {
        content.document.querySelector(
          "ai-window"
        ).smartbar.view.selectedRowIndex = 0;
      });

      await BrowserTestUtils.synthesizeKey(
        "KEY_Tab",
        { shiftKey: true },
        browser
      );

      await waitForFocusChain(
        browser,
        chain => chain.at(-1)?.id === "chevron-button",
        "Shift+Tab from the first result should land on the chevron"
      );
    });

    it("closes the suggestions on Escape from an action button", async () => {
      // Move focus to the first action button with view open.
      await SpecialPowers.spawn(browser, [], async () => {
        content.document
          .querySelector("ai-window")
          .smartbar.focusFirstActionButton();
      });

      await BrowserTestUtils.synthesizeKey("KEY_Escape", {}, browser);

      await SpecialPowers.spawn(browser, [], async () => {
        const smartbar = content.document.querySelector("ai-window").smartbar;
        await ContentTaskUtils.waitForCondition(
          () => !smartbar.hasAttribute("open"),
          "Escape from an action button should close the suggestions view"
        );
        Assert.ok(
          smartbar.matches(":focus-within"),
          "Focus should return inside the smartbar input after Escape"
        );
      });
    });
  });

  it("keeps the context chips on Shift+Tab", async () => {
    await SpecialPowers.spawn(browser, [], async () => {
      const aiWindowElement = content.document.querySelector("ai-window");
      const smartbar = await ContentTaskUtils.waitForCondition(
        () => aiWindowElement.smartbar,
        "Wait for Smartbar to be rendered"
      );
      smartbar.addContextMention({
        type: "tab",
        url: "https://example.com/preserved",
        label: "Preserved Tab",
        iconSrc: "",
      });
      const chipContainer = smartbar.querySelector(
        ".smartbar-context-chips-header"
      );
      await ContentTaskUtils.waitForCondition(
        () => chipContainer.websites.length >= 1,
        "Chip should be added"
      );
    });
    await promiseSmartbarSuggestionsOpen(browser, () =>
      typeInSmartbar(browser, "hello")
    );

    await BrowserTestUtils.synthesizeKey(
      "KEY_Tab",
      { shiftKey: true },
      browser
    );

    await SpecialPowers.spawn(browser, [], async () => {
      const chipContainer = content.document
        .querySelector("ai-window")
        .smartbar.querySelector(".smartbar-context-chips-header");
      Assert.greaterOrEqual(
        chipContainer.websites.length,
        1,
        "Context chips should be preserved after Shift+Tab"
      );
    });
  });
});

/**
 * Selects the very last selectable element of the suggestions view, which may
 * be a menu button within the last row rather than the row content, so Tab
 * hits the cycle boundary.
 *
 * @param {MozBrowser} browser - The browser hosting the Smartbar
 */
async function selectLastSelectableElement(browser) {
  await SpecialPowers.spawn(browser, [], async () => {
    const smartbar = content.document.querySelector("ai-window").smartbar;
    smartbar.view.selectedRowIndex = -1;
    smartbar.view.selectBy(1, { reverse: true, userPressedTab: true });
  });
}

/**
 * Walks the activeElement chain across shadow-DOM boundaries in the
 * content document. Returns each element's localName and id so the
 * result is serializable across the process boundary.
 *
 * @param {MozBrowser} browser
 * @returns {Promise<Array<{localName: string, id: string}>>}
 */
async function getFocusChain(browser) {
  return SpecialPowers.spawn(browser, [], () => {
    const chain = [];
    let root = content.document;
    while (root?.activeElement) {
      chain.push({
        localName: root.activeElement.localName,
        id: root.activeElement.id,
      });
      root = root.activeElement.shadowRoot;
    }
    return chain;
  });
}

/**
 * Polls until the activeElement chain matches a predicate.
 *
 * @param {MozBrowser} browser
 * @param {(chain: Array<{localName: string, id: string}>) => boolean} predicate
 * @param {string} message
 */
async function waitForFocusChain(browser, predicate, message) {
  return TestUtils.waitForCondition(async () => {
    return predicate(await getFocusChain(browser));
  }, message);
}
