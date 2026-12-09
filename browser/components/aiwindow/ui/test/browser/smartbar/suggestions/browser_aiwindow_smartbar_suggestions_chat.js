/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests for the Smartbar's suggestions view in the Smart Window once a chat
 * is submitted or active.
 */

"use strict";

describe("Smartbar suggestions view with a chat", () => {
  const page = useSharedAIWindow({ engine: true });
  let browser;

  beforeEach(async () => {
    browser = page.browser;
  });

  it("closes after submitting the first prompt", async () => {
    await promiseSmartbarSuggestionsOpen(browser, () =>
      typeInSmartbar(browser, "test")
    );
    await assertSmartbarSuggestionsVisible(browser, true);

    await submitSmartbar(browser);

    await SpecialPowers.spawn(browser, [], () =>
      ContentTaskUtils.waitForCondition(
        () => !content.document.querySelector("ai-window").smartbar.value,
        "Wait for the Smartbar to clear after submit"
      )
    );
    await promiseSmartbarSuggestionsClose(browser);
    await assertSmartbarSuggestionsVisible(browser, false, "top");
  });

  it("commits Enter in chat mode as chat", async () => {
    // Typing a plain question puts the smartbar in "chat" mode. Pressing Enter
    // should commit as chat, not navigate.
    await promiseSmartbarSuggestionsOpen(browser, () =>
      typeInSmartbar(browser, "what is the capital of france")
    );
    await waitForSmartbarAction(browser, "chat");
    await stubLoadURL(browser);

    const { smartbar } = page;

    const committed = BrowserTestUtils.waitForEvent(
      browser.contentDocument,
      "smartbar-commit"
    );

    const inputCta = smartbar.querySelector("input-cta");
    await waitForAttribute(
      inputCta,
      "action",
      () => inputCta.getAttribute("action") !== "stop",
      "Wait for generation to complete before submitting via Enter"
    );

    smartbar.inputField.focus();
    EventUtils.synthesizeKey("KEY_Enter", {}, browser.contentWindow);

    const { detail } = await committed;
    const committedAction = detail.action;

    Assert.equal(
      committedAction,
      "chat",
      "Pressing Enter with the CTA in chat mode should commit as chat"
    );
  });

  describe("once a chat is active", () => {
    let aiWindowElement;

    beforeEach(async () => {
      await AIWindowTestUtils.dispatchSmartbarCommit(
        browser,
        "initial prompt",
        "chat"
      );
      aiWindowElement =
        browser.contentWindow.document.querySelector("ai-window");
      await waitForAttribute(
        aiWindowElement,
        "class",
        () => aiWindowElement.classList.contains("chat-active"),
        "chat-active is applied"
      );
    });

    it("stays closed when typing a follow-up", async () => {
      await typeInSmartbar(browser, "follow up");

      const viewIsOpen = await SpecialPowers.spawn(browser, [], async () => {
        const smartbar = content.document.querySelector("ai-window").smartbar;
        return smartbar.view.isOpen;
      });
      Assert.ok(
        !viewIsOpen,
        "Suggestions view should not open when chat is active"
      );
    });

    it("stays closed when the input is focused", async () => {
      const viewIsOpen = await SpecialPowers.spawn(browser, [], async () => {
        const smartbar = content.document.querySelector("ai-window").smartbar;
        smartbar.inputField.blur();
        smartbar.dispatchEvent(
          new content.MouseEvent("mousedown", { bubbles: true })
        );
        smartbar.inputField.focus();
        smartbar.dispatchEvent(
          new content.MouseEvent("mouseup", { bubbles: true })
        );
        return smartbar.view.isOpen;
      });

      Assert.ok(
        !viewIsOpen,
        "Suggestions view should not open on focus when chat is active"
      );
    });

    it("opens above the input after starting a new chat", async () => {
      aiWindowElement.onCreateNewChatClick();

      await promiseSmartbarSuggestionsOpen(browser, () =>
        typeInSmartbar(browser, "test")
      );

      await assertSmartbarSuggestionsVisible(browser, true, "top");
    });
  });
});
