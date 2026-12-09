/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests for the Smartbar's suggestions view in the Smart Window once a chat
 * is submitted or active.
 */

"use strict";

let win;

add_setup(async function () {
  win = await withMockedEngines(openSharedAIWindow);
});

describe("Smartbar suggestions view with a chat", () => {
  let mockEngineManager;
  let browser;

  beforeEach(async () => {
    mockEngineManager = new MockEngineManager();
    await openOnlyAIWindowTab(win);
    browser = win.gBrowser.selectedBrowser;
  });

  afterEach(async () => {
    await mockEngineManager?.cleanupMocks();
    mockEngineManager = null;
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

    const committedAction = await SpecialPowers.spawn(browser, [], async () => {
      const aiWindowElement = content.document.querySelector("ai-window");
      const smartbar = aiWindowElement.smartbar;

      let action = null;
      content.document.addEventListener(
        "smartbar-commit",
        e => {
          action = e.detail.action;
        },
        { once: true }
      );

      const inputCta = smartbar.querySelector("input-cta");
      await ContentTaskUtils.waitForCondition(
        () => inputCta.getAttribute("action") !== "stop",
        "Wait for generation to complete before submitting via Enter"
      );

      smartbar.inputField.focus();
      EventUtils.synthesizeKey("KEY_Enter", {}, content);

      await ContentTaskUtils.waitForCondition(
        () => action !== null,
        "Wait for the smartbar-commit event"
      );

      return action;
    });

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
      await TestUtils.waitForCondition(
        () => aiWindowElement.classList.contains("chat-active"),
        "Wait for the chat layout to be active"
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
