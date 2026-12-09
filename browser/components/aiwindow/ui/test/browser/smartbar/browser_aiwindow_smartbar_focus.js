/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests Smartbar focus ring behavior, which matches the address bar:
 * - The ring shows on any focus of the input (auto-focus, script, mouse or
 *   keyboard) and stays while the user types
 * - The ring stays while the view is open, until the user arrows into it
 * - The classic urlbar focus border never paints next to the ring
 *
 * The accessibility theme cases are in browser_aiwindow_smartbar_focus_contrast.js.
 */

"use strict";

let browser;

add_setup(async function () {
  const win = await openSharedAIWindow();
  browser = win.gBrowser.selectedBrowser;
});

describe("Smartbar focus", () => {
  // Runs first, while the Smartbar still has the focus it took on load.
  it("shows the ring after auto-focus", async () => {
    const outline = await getAutoFocusOutline(browser);

    Assert.ok(isVisibleOutline(outline), "Focus ring after auto-focus");
  });

  describe("from an empty Smartbar", () => {
    beforeEach(async () => {
      await resetSmartbar(browser);
    });

    it("shows the ring without the urlbar border on script focus", async () => {
      const { outline, border, blurredBorder, open } = await focusSmartbar(
        browser,
        "script"
      );

      Assert.ok(!open, "Sanity check: the view is closed after script focus");
      Assert.ok(isVisibleOutline(outline), "Focus ring after script focus");
      Assert.equal(
        border,
        blurredBorder,
        "The urlbar focus border should not paint on script focus"
      );
    });

    it("shows the ring without the urlbar border on mouse focus", async () => {
      const { outline, border, blurredBorder, open } = await focusSmartbar(
        browser,
        "mouse"
      );

      Assert.ok(!open, "Sanity check: the view is closed after mouse focus");
      Assert.ok(isVisibleOutline(outline), "Focus ring after mouse focus");
      Assert.equal(
        border,
        blurredBorder,
        "The urlbar focus border should not paint on mouse focus"
      );
    });

    it("shows the ring without the urlbar border on keyboard focus", async () => {
      const { outline, border, blurredBorder, open } = await focusSmartbar(
        browser,
        "keyboard"
      );

      Assert.ok(!open, "Sanity check: the view is closed after keyboard focus");
      Assert.ok(isVisibleOutline(outline), "Focus ring after keyboard focus");
      Assert.equal(
        border,
        blurredBorder,
        "The urlbar focus border should not paint on keyboard focus"
      );
    });

    it("hides the ring when tabbing to a button", async () => {
      const { outline } = await focusSmartbar(browser, "keyboard");
      Assert.ok(
        isVisibleOutline(outline),
        "Sanity check: keyboard focus shows the ring"
      );

      const outlineOnButton = await SpecialPowers.spawn(
        browser,
        [],
        async () => {
          const aiWindowElement = content.document.querySelector("ai-window");
          const smartbar = aiWindowElement.smartbar;
          EventUtils.synthesizeKey("KEY_Tab", {}, content);
          await ContentTaskUtils.waitForCondition(
            () =>
              aiWindowElement.shadowRoot.activeElement ==
              smartbar.querySelector("context-icon-button"),
            "Wait for focus to move to the button"
          );
          const style = content.getComputedStyle(
            smartbar.querySelector(".urlbar-background")
          );
          return {
            style: style.outlineStyle,
            width: style.outlineWidth,
            color: style.outlineColor,
          };
        }
      );

      Assert.ok(
        !isVisibleOutline(outlineOnButton),
        "The Smartbar ring should not show when a button inside it is focused"
      );
    });

    it("keeps the ring while the view is open until the user arrows into it", async () => {
      await promiseSmartbarSuggestionsOpen(browser, () =>
        typeInSmartbar(browser, "aaaaaaaaaaaaaa")
      );

      const result = await SpecialPowers.spawn(browser, [], async () => {
        const aiWindowElement = content.document.querySelector("ai-window");
        const smartbar = aiWindowElement.smartbar;
        const background = smartbar.querySelector(".urlbar-background");
        const state = () => {
          const style = content.getComputedStyle(background);
          return {
            bar: {
              style: style.outlineStyle,
              width: style.outlineWidth,
              color: style.outlineColor,
            },
            gradientBorder:
              content.getComputedStyle(background, "::after").display != "none",
            open: smartbar.hasAttribute("open"),
          };
        };
        const hasActiveDescendant = () =>
          smartbar.inputField.hasAttribute("aria-activedescendant");
        const whileTyping = state();

        EventUtils.synthesizeKey("KEY_ArrowDown", {}, content);
        await ContentTaskUtils.waitForCondition(
          hasActiveDescendant,
          "Wait for a result to get keyboard selection"
        );
        const afterArrowDown = state();

        EventUtils.sendString("b", content);
        await ContentTaskUtils.waitForCondition(
          () => !hasActiveDescendant(),
          "Wait for typing to move the selection back to the input"
        );
        const afterTypingAgain = state();

        smartbar.view.close();
        await ContentTaskUtils.waitForCondition(
          () => !smartbar.hasAttribute("open"),
          "Wait for the view to close"
        );
        return {
          whileTyping,
          afterArrowDown,
          afterTypingAgain,
          afterClose: state(),
          focused: smartbar.focused,
        };
      });

      Assert.ok(result.whileTyping.open, "Sanity check: the view is open");
      Assert.ok(
        isVisibleOutline(result.whileTyping.bar),
        "The ring stays while the user types with the view open"
      );
      Assert.ok(
        !result.whileTyping.gradientBorder,
        "The ring replaces the gradient border while the view is open"
      );
      Assert.ok(
        !isVisibleOutline(result.afterArrowDown.bar),
        "The ring goes away once the user arrows into the results"
      );
      Assert.ok(
        result.afterArrowDown.gradientBorder,
        "The gradient border shows while a result has keyboard selection"
      );
      Assert.ok(
        isVisibleOutline(result.afterTypingAgain.bar),
        "The ring comes back when the user types again"
      );
      Assert.ok(result.focused, "Sanity check: the input keeps focus");
      Assert.ok(
        isVisibleOutline(result.afterClose.bar),
        "The ring stays after the view closes"
      );
    });

    it("shows the ring on a click and while typing", async () => {
      const result = await clickAndTypeInSmartbar(browser, {
        suppressQueries: false,
      });

      Assert.ok(
        isVisibleOutline(result.rightAfterClick),
        "Focus ring right after a click by default"
      );
      Assert.ok(
        isVisibleOutline(result.whileTyping),
        "The ring stays while the user types by default"
      );
    });

    it("shows the ring on a click and while typing with queries suppressed", async () => {
      const result = await clickAndTypeInSmartbar(browser, {
        suppressQueries: true,
      });

      Assert.ok(
        isVisibleOutline(result.rightAfterClick),
        "Focus ring right after a click with queries suppressed"
      );
      Assert.ok(
        isVisibleOutline(result.whileTyping),
        "The ring stays while the user types with queries suppressed"
      );
      Assert.ok(!result.open, "Sanity check: no view opens");
    });

    describe("with forced colors", () => {
      beforeEach(async () => {
        browser.browsingContext.forcedColorsOverride = "active";
        const forcedColors = await SpecialPowers.spawn(
          browser,
          [],
          () => content.matchMedia("(forced-colors)").matches
        );
        Assert.ok(forcedColors, "Sanity check: forced colors are active");
      });

      afterEach(() => {
        browser.browsingContext.forcedColorsOverride = "none";
      });

      it("shows a focus indicator on script focus", async () => {
        const { outline, border, blurredBorder } = await focusSmartbar(
          browser,
          "script"
        );

        Assert.ok(
          isVisibleOutline(outline) || border != blurredBorder,
          "Forced-colors focus indicator after script focus"
        );
      });

      it("shows a focus indicator on mouse focus", async () => {
        const { outline, border, blurredBorder } = await focusSmartbar(
          browser,
          "mouse"
        );

        Assert.ok(
          isVisibleOutline(outline) || border != blurredBorder,
          "Forced-colors focus indicator after mouse focus"
        );
      });

      it("shows a focus indicator on keyboard focus", async () => {
        const { outline, border, blurredBorder } = await focusSmartbar(
          browser,
          "keyboard"
        );

        Assert.ok(
          isVisibleOutline(outline) || border != blurredBorder,
          "Forced-colors focus indicator after keyboard focus"
        );
      });
    });

    // Bug 2028662: action-button shadow targets must keep the suggestions
    // view open through mousedown (preventDefault to hold focus) and blur
    // (don't close when focus moves into the button's shadow tree).
    describe("with the suggestions view open", () => {
      beforeEach(async () => {
        await promiseSmartbarSuggestionsOpen(browser, () =>
          typeInSmartbar(browser, "aaaaaaaaaaaaaa")
        );
      });

      it("keeps the view open on a press of the context button", async () => {
        const { defaultPrevented, viewOpen } = await pressActionButton(
          browser,
          "context-icon-button"
        );

        Assert.ok(
          defaultPrevented,
          "mousedown on context-icon-button should be preventDefault'd so focus stays on the input"
        );
        Assert.ok(
          viewOpen,
          "View should stay open after blur into context-icon-button's shadow"
        );
      });

      it("holds focus on a mousedown on the context button's moz-button", async () => {
        const defaultPrevented = await SpecialPowers.spawn(browser, [], () => {
          const innerTarget = content.document
            .querySelector("ai-window")
            .smartbar.querySelector("context-icon-button")
            .shadowRoot.querySelector("moz-button");
          const innerMousedown = new content.MouseEvent("mousedown", {
            bubbles: true,
            composed: true,
            cancelable: true,
          });
          innerTarget.dispatchEvent(innerMousedown);
          innerTarget.dispatchEvent(
            new content.MouseEvent("mouseup", {
              bubbles: true,
              composed: true,
            })
          );
          return innerMousedown.defaultPrevented;
        });

        Assert.ok(
          defaultPrevented,
          "context-icon-button's mousedown handler should preventDefault"
        );
      });

      it("keeps the view open on a press of the memories button", async () => {
        const { defaultPrevented, viewOpen } = await pressActionButton(
          browser,
          "memories-icon-button"
        );

        Assert.ok(
          defaultPrevented,
          "mousedown on memories-icon-button should be preventDefault'd so focus stays on the input"
        );
        Assert.ok(
          viewOpen,
          "View should stay open after blur into memories-icon-button's shadow"
        );
      });

      it("keeps the view open on a press of the submit button", async () => {
        const { defaultPrevented, viewOpen } = await pressActionButton(
          browser,
          "input-cta"
        );

        Assert.ok(
          defaultPrevented,
          "mousedown on input-cta should be preventDefault'd so focus stays on the input"
        );
        Assert.ok(
          viewOpen,
          "View should stay open after blur into input-cta's shadow"
        );
      });
    });

    it("does not focus the input on a press of the button container", async () => {
      const result = await SpecialPowers.spawn(browser, [], async () => {
        const smartbar = content.document.querySelector("ai-window").smartbar;
        smartbar.inputField.blur();
        await ContentTaskUtils.waitForCondition(
          () => !smartbar.focused,
          "Smartbar should not be focused"
        );
        const buttonContainer = smartbar.querySelector(
          ".smartbar-button-container"
        );
        if (!buttonContainer) {
          throw new Error("Smartbar button container not found");
        }
        const initiallyFocused = smartbar.focused;
        const mousedownEvent = new content.MouseEvent("mousedown", {
          bubbles: true,
          composed: true,
          cancelable: true,
        });
        // Manually set composedTarget to match what the browser would set
        Object.defineProperty(mousedownEvent, "composedTarget", {
          value: buttonContainer,
          writable: false,
        });

        buttonContainer.dispatchEvent(mousedownEvent);
        buttonContainer.dispatchEvent(
          new content.MouseEvent("mouseup", { bubbles: true, composed: true })
        );

        return {
          initiallyFocused,
          defaultPrevented: mousedownEvent.defaultPrevented,
          focused: smartbar.focused,
          inputIsActive: content.document.activeElement === smartbar.inputField,
        };
      });

      Assert.ok(
        !result.initiallyFocused,
        "Smartbar should not be initially focused"
      );
      Assert.ok(
        result.defaultPrevented,
        "mousedown on the button container should be preventDefault'd so focus stays put"
      );
      Assert.ok(
        !result.focused,
        "Smartbar should remain unfocused after clicking button container"
      );
      Assert.equal(
        result.inputIsActive,
        false,
        "Input field should not be the active element"
      );
    });

    describe("with new tab auto-focus disabled", () => {
      let tab;

      beforeEach(async () => {
        await SpecialPowers.pushPrefEnv({
          set: [["browser.smartwindow.newtab.focusSmartbar", false]],
        });
      });

      afterEach(async () => {
        if (tab) {
          BrowserTestUtils.removeTab(tab, { skipSessionStore: true });
          tab = null;
        }
        await SpecialPowers.popPrefEnv();
      });

      it("leaves the focus in the address bar on a new tab", async () => {
        const win = browser.documentGlobal;
        const opened = BrowserTestUtils.waitForNewTab(
          win.gBrowser,
          AIWINDOW_URL,
          true
        );

        win.BrowserCommands.openTab();

        tab = await opened;
        const smartbarFocused = await SpecialPowers.spawn(
          tab.linkedBrowser,
          [],
          async () => {
            const smartbar = await ContentTaskUtils.waitForCondition(
              () => content.document.querySelector("ai-window")?.smartbar,
              "Wait for Smartbar to be rendered"
            );
            return smartbar.focused;
          }
        );
        Assert.ok(
          !smartbarFocused,
          "Smartbar should not take focus on a new tab"
        );
        Assert.ok(win.gURLBar.focused, "Address bar should retain focus");
      });
    });
  });
});

/**
 * Waits for the Smartbar to be auto-focused and reports its outline.
 *
 * @param {MozBrowser} pageBrowser
 * @returns {Promise<object>} Computed outline properties of the bar.
 */
async function getAutoFocusOutline(pageBrowser) {
  return SpecialPowers.spawn(pageBrowser, [], async () => {
    const aiWindowElement = content.document.querySelector("ai-window");
    const smartbar = await ContentTaskUtils.waitForCondition(
      () => aiWindowElement.smartbar,
      "Wait for Smartbar to be rendered"
    );
    await ContentTaskUtils.waitForCondition(
      () => smartbar.focused,
      "Wait for initial auto-focus"
    );
    const style = content.getComputedStyle(
      smartbar.querySelector(".urlbar-background")
    );
    return {
      style: style.outlineStyle,
      width: style.outlineWidth,
      color: style.outlineColor,
    };
  });
}

/**
 * Blurs the Smartbar, clicks back into it and types, reporting its outline
 * right after the click and while typing.
 *
 * @param {MozBrowser} pageBrowser
 * @param {object} options
 * @param {boolean} options.suppressQueries - Whether to suppress queries
 *   first, as a chat does.
 * @returns {Promise<{rightAfterClick: object, whileTyping: object, open: boolean}>}
 */
async function clickAndTypeInSmartbar(pageBrowser, { suppressQueries }) {
  return SpecialPowers.spawn(pageBrowser, [suppressQueries], async suppress => {
    const smartbar = content.document.querySelector("ai-window").smartbar;
    const background = smartbar.querySelector(".urlbar-background");
    const outlineOf = () => {
      const style = content.getComputedStyle(background);
      return {
        style: style.outlineStyle,
        width: style.outlineWidth,
        color: style.outlineColor,
      };
    };
    if (suppress) {
      smartbar.suppressStartQuery({ permanent: true });
    }
    smartbar.inputField.blur();
    await ContentTaskUtils.waitForCondition(
      () => !smartbar.focused,
      "Wait for Smartbar to lose focus"
    );

    EventUtils.synthesizeMouseAtCenter(smartbar.inputField, {}, content);
    const rightAfterClick = outlineOf();
    EventUtils.sendString("draft", content);
    await ContentTaskUtils.waitForCondition(
      () => smartbar.hasAttribute("usertyping"),
      "Wait for the typed text"
    );
    await smartbar.lastQueryContextPromise;

    return {
      rightAfterClick,
      whileTyping: outlineOf(),
      open: smartbar.hasAttribute("open"),
    };
  });
}

/**
 * Presses an action button inside the Smartbar the way a click into its
 * shadow tree would, then blurs the input into that tree.
 *
 * @param {MozBrowser} pageBrowser
 * @param {string} hostName - The button's element name, e.g. "input-cta".
 * @returns {Promise<{defaultPrevented: boolean, viewOpen: boolean}>}
 */
async function pressActionButton(pageBrowser, hostName) {
  return SpecialPowers.spawn(pageBrowser, [hostName], name => {
    const smartbar = content.document.querySelector("ai-window").smartbar;
    const host = smartbar.querySelector(name);
    if (!host) {
      throw new Error(`${name} must exist`);
    }
    const innerTarget = host.shadowRoot?.querySelector("moz-button") ?? host;
    const mousedown = new content.MouseEvent("mousedown", {
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    Object.defineProperty(mousedown, "composedTarget", {
      value: innerTarget,
      writable: false,
    });
    host.dispatchEvent(mousedown);
    host.dispatchEvent(
      new content.MouseEvent("mouseup", { bubbles: true, composed: true })
    );

    smartbar.inputField.dispatchEvent(
      new content.FocusEvent("blur", {
        bubbles: false,
        composed: true,
        relatedTarget: innerTarget,
      })
    );

    return {
      defaultPrevented: mousedown.defaultPrevented,
      viewOpen: smartbar.view.isOpen,
    };
  });
}
