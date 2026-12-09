/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const QUERY = "tell me a random fact about something";

let win;

add_setup(async function () {
  win = await openSharedAIWindow();
});

describe("Smartbar Ask row and query", () => {
  let browser;

  beforeEach(async () => {
    await openOnlyAIWindowTab(win);
    browser = win.gBrowser.selectedBrowser;
  });

  // Arrowing down to an "Ask" row in the smartbar should not delete the typed
  // query.
  it("keeps the query after arrowing back to the Ask row", async () => {
    await promiseSmartbarSuggestionsOpen(browser, () =>
      typeInSmartbar(browser, QUERY)
    );

    await SpecialPowers.spawn(browser, [QUERY], async expectedQuery => {
      const aiWindowElement = content.document.querySelector("ai-window");
      const smartbar = aiWindowElement.smartbar;
      const selectedType = () =>
        smartbar
          .querySelector(".urlbarView-row[selected]")
          ?.getAttribute("type");
      Assert.equal(
        selectedType(),
        "ai_chat",
        "Initial selection should be the AI_CHAT heuristic row"
      );

      // ArrowDown away from AI_CHAT to the next row.
      EventUtils.synthesizeKey("KEY_ArrowDown", {}, content);
      await ContentTaskUtils.waitForCondition(
        () => selectedType() !== "ai_chat",
        "Selection should move away from ai_chat"
      );
      // ArrowDown again to wrap back to the AI_CHAT row.
      EventUtils.synthesizeKey("KEY_ArrowDown", {}, content);
      await ContentTaskUtils.waitForCondition(
        () => selectedType() === "ai_chat",
        "Selection should wrap back to ai_chat"
      );

      Assert.equal(
        smartbar.value,
        expectedQuery,
        "Smartbar value should be preserved after arrowing to the Ask row"
      );
    });
  });

  // Clicking into the smartbar input when it is not focused inserts a caret.
  it("puts a caret where a click refocuses the input", async () => {
    await promiseSmartbarSuggestionsOpen(browser, () =>
      typeInSmartbar(browser, QUERY)
    );
    await blurSmartbar(browser);

    await SpecialPowers.spawn(browser, [QUERY.length], async length => {
      const smartbar = content.document.querySelector("ai-window").smartbar;
      const y = smartbar.inputField.getBoundingClientRect().height / 2;
      EventUtils.synthesizeMouse(smartbar.inputField, 100, y, {}, content);
      await ContentTaskUtils.waitForMutationCondition(
        smartbar,
        { attributes: true, attributeFilter: ["focused"] },
        () => smartbar.focused
      );

      Assert.equal(
        smartbar.selectionStart,
        smartbar.selectionEnd,
        "Caret is collapsed"
      );
      Assert.greater(smartbar.selectionStart, 0, "Caret is not at the start");
      Assert.less(smartbar.selectionStart, length, "Caret is not at the end");
    });
  });

  describe("submitting to the chat", () => {
    let sb;
    let fetchWithHistoryStub;
    let fetched;

    beforeEach(() => {
      sb = sinon.createSandbox();
      fetched = Promise.withResolvers();
      fetchWithHistoryStub = sb
        .stub(Chat, "fetchWithHistory")
        .callsFake(() => fetched.resolve());
      sb.stub(openAIEngine, "build").resolves({});
    });

    afterEach(() => {
      sb?.restore();
      sb = null;
    });

    // Verified via the Chat.fetchWithHistory call-site (integration-level
    // check).
    it("submits the query when the Ask row is clicked", async () => {
      const query = "tell me a random fact about something?";
      await promiseSmartbarSuggestionsOpen(browser, () =>
        typeInSmartbar(browser, query)
      );

      await SpecialPowers.spawn(browser, [], async () => {
        const smartbar = content.document.querySelector("ai-window").smartbar;
        const aiChatRow = smartbar.querySelector(
          '.urlbarView-row[type="ai_chat"]'
        );
        Assert.ok(aiChatRow, "AI_CHAT row should exist in the dropdown");

        EventUtils.synthesizeMouseAtCenter(aiChatRow, {}, content);

        await ContentTaskUtils.waitForCondition(
          () => !smartbar.view.isOpen,
          "View should close after clicking the AI_CHAT row"
        );
        Assert.equal(
          smartbar.value,
          "",
          "Smartbar should be cleared after clicking the AI_CHAT row"
        );
      });
      await TestUtils.waitForCondition(
        () => fetchWithHistoryStub.calledOnce,
        "fetchWithHistory should be called after picking the AI_CHAT row"
      );
      Assert.equal(
        getSubmittedPrompt(fetchWithHistoryStub),
        query,
        "Chat conversation should contain the picked query"
      );
    });

    it("submits through the button after a blur", async () => {
      await promiseSmartbarSuggestionsOpen(browser, () =>
        typeInSmartbar(browser, QUERY)
      );
      await blurSmartbar(browser);
      await assertSmartbarValue(
        browser,
        QUERY,
        "Blurring should not discard the query"
      );

      await submitSmartbar(browser, { useButton: true, action: null });

      await fetched.promise;
      Assert.equal(
        getSubmittedPrompt(fetchWithHistoryStub),
        QUERY,
        "Conversation contains the query"
      );
    });

    it("submits after a blur and a click back into the input", async () => {
      await promiseSmartbarSuggestionsOpen(browser, () =>
        typeInSmartbar(browser, QUERY)
      );
      await blurSmartbar(browser);
      await assertSmartbarValue(
        browser,
        QUERY,
        "Blurring should not discard the query"
      );
      await SpecialPowers.spawn(browser, [], async () => {
        const smartbar = content.document.querySelector("ai-window").smartbar;
        EventUtils.synthesizeMouseAtCenter(smartbar.inputField, {}, content);
        await ContentTaskUtils.waitForCondition(
          () => smartbar.focused,
          "Smartbar should be refocused"
        );
      });

      await submitSmartbar(browser);

      await fetched.promise;
      Assert.equal(
        getSubmittedPrompt(fetchWithHistoryStub),
        QUERY,
        "Conversation contains the query"
      );
    });

    // Dismissing the suggestions by pressing Escape does not discard the
    // query.
    it("submits after Escape dismisses the suggestions", async () => {
      await promiseSmartbarSuggestionsOpen(browser, () =>
        typeInSmartbar(browser, QUERY)
      );
      await SpecialPowers.spawn(browser, [], async () => {
        EventUtils.synthesizeKey("KEY_Escape", {}, content);
      });
      await promiseSmartbarSuggestionsClose(browser);
      await SpecialPowers.spawn(browser, [], async () => {
        EventUtils.synthesizeKey("KEY_Escape", {}, content);
      });
      await assertSmartbarValue(
        browser,
        QUERY,
        "Escape should not discard the query"
      );
      await SpecialPowers.spawn(browser, [], async () => {
        const smartbar = content.document.querySelector("ai-window").smartbar;
        Assert.equal(
          smartbar.selectionStart,
          smartbar.selectionEnd,
          "Escape should not select the query"
        );
      });

      await submitSmartbar(browser);

      await fetched.promise;
      Assert.equal(
        getSubmittedPrompt(fetchWithHistoryStub),
        QUERY,
        "Conversation contains the query"
      );
    });

    describe("when the intent is search", () => {
      beforeEach(() => {
        // Return "search" intent so the "ask" row is not a heuristic result.
        gIntentEngineStub.resolves({
          run() {
            return [
              { label: "search", score: 0.95 },
              { label: "chat", score: 0.05 },
            ];
          },
        });
      });

      afterEach(() => {
        gIntentEngineStub.resolves({
          run() {
            return [
              { label: "chat", score: 0.95 },
              { label: "search", score: 0.05 },
            ];
          },
        });
      });

      it("submits the query when Enter picks the Ask row", async () => {
        const query = "test";
        await promiseSmartbarSuggestionsOpen(browser, () =>
          typeInSmartbar(browser, query)
        );

        await SpecialPowers.spawn(browser, [], async () => {
          const smartbar = content.document.querySelector("ai-window").smartbar;
          const view = smartbar.querySelector(".urlbarView-results");
          const getSelectedResultType = () =>
            smartbar
              .querySelector(".urlbarView-row[selected]")
              .getAttribute("type");
          EventUtils.synthesizeKey("KEY_ArrowDown", {}, content);
          await ContentTaskUtils.waitForMutationCondition(
            view,
            { attributes: true, subtree: true },
            () => getSelectedResultType() === "ai_chat"
          );

          EventUtils.synthesizeKey("KEY_Enter", {}, content);

          await ContentTaskUtils.waitForCondition(
            () => !smartbar.view.isOpen,
            "View should close after pressing Enter on the AI_CHAT row"
          );
          Assert.equal(
            smartbar.value,
            "",
            "Smartbar should be cleared after pressing Enter on the AI_CHAT row"
          );
        });
        await fetched.promise;
        Assert.equal(
          getSubmittedPrompt(fetchWithHistoryStub),
          query,
          "Chat conversation should contain the picked result query"
        );
      });
    });
  });
});

/**
 * Blurs the Smartbar input and waits for its suggestions to close.
 *
 * @param {MozBrowser} browser
 */
async function blurSmartbar(browser) {
  await SpecialPowers.spawn(browser, [], async () => {
    content.document.querySelector("ai-window").smartbar.inputField.blur();
  });
  await promiseSmartbarSuggestionsClose(browser);
}

/**
 * @param {sinon.SinonStub} fetchWithHistoryStub - The stubbed chat request.
 * @returns {string} The last user message of the first chat request.
 */
function getSubmittedPrompt(fetchWithHistoryStub) {
  const { conversation } = fetchWithHistoryStub.firstCall.args[0];
  return conversation
    .getMessagesInChatCompletionsFormat()
    .findLast(m => m.role === "user").content;
}
