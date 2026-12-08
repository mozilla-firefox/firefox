/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../head.js */
Services.scriptloader.loadSubScript(
  new URL("../head.js", getRootDirectory(gTestPath)).href,
  this
);

const { ChatStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/aiwindow/ui/modules/ChatStore.sys.mjs"
);
const { MockEngineManager } = ChromeUtils.importESModule(
  "resource://testing-common/AIWindowTestUtils.sys.mjs"
);

const MAX_TURNS_PREF = "browser.smartwindow.chat.maxTurns";
const TURN_LIMIT_HEADER = "smartwindow-assistant-error-max-length-header";

describe("when a chat reaches its turn limit", () => {
  let gWin;
  let gSidebarBrowser;
  let gAichatBrowser;
  let gConversation;
  let gRestoreSignIn;
  let gMockEngineManager;

  beforeEach(async () => {
    gRestoreSignIn = skipSignIn();
    gMockEngineManager = new MockEngineManager();
    ({ win: gWin, sidebarBrowser: gSidebarBrowser } =
      await openAIWindowWithSidebar());
    gAichatBrowser = await getAichatBrowser(gSidebarBrowser);
    gConversation = openChatWithTurns(gSidebarBrowser, 49);
  });

  afterEach(async () => {
    await BrowserTestUtils.closeWindow(gWin);
    await gMockEngineManager.cleanupMocks();
    gRestoreSignIn();
    await ChatStore.deleteConversationById(gConversation.id);
    Services.fog.testResetFOG();
  });

  describe("and the 50th reply has been received", () => {
    beforeEach(async () => {
      await sendChatMessage(gSidebarBrowser, "Question 50");
      await gMockEngineManager.respondTo({
        purpose: "chat",
        response: "Answer 50",
      });
      await waitForTurnComplete(gSidebarBrowser);
    });

    it("should not show the max length notice yet", async () => {
      Assert.ok(
        !(await hasAssistantError(gAichatBrowser)),
        "No max length notice is shown after the 50th reply"
      );
      Assert.ok(
        (await getSidebarChatMessages(gSidebarBrowser)).some(
          message =>
            message.role === "assistant" && message.message === "Answer 50"
        ),
        "The 50th reply stays in the chat"
      );
    });

    it("should show the max length notice when sending another message", async () => {
      Services.fog.testResetFOG();

      await sendChatMessage(gSidebarBrowser, "Question 51");

      Assert.equal(
        await waitForAssistantErrorHeader(gAichatBrowser),
        TURN_LIMIT_HEADER,
        "The max length notice is shown"
      );
      Assert.equal(
        Glean.smartWindow.chatSubmit.testGetValue(),
        null,
        "The 51st message is not submitted"
      );
    });

    it("should keep the typed message in the smartbar", async () => {
      await sendChatMessage(gSidebarBrowser, "Question 51");
      await waitForAssistantErrorHeader(gAichatBrowser);

      await assertSmartbarValue(
        gSidebarBrowser,
        "Question 51",
        "The message stays in the smartbar"
      );
    });
  });

  describe("and the limit is turned off", () => {
    beforeEach(async () => {
      await SpecialPowers.pushPrefEnv({ set: [[MAX_TURNS_PREF, 0]] });
    });

    afterEach(async () => {
      await SpecialPowers.popPrefEnv();
    });

    it("should keep submitting messages after the 50th reply", async () => {
      await sendChatMessage(gSidebarBrowser, "Question 50");
      await gMockEngineManager.respondTo({
        purpose: "chat",
        response: "Answer 50",
      });
      await waitForTurnComplete(gSidebarBrowser);

      Assert.ok(
        !(await hasAssistantError(gAichatBrowser)),
        "No max length notice is shown after the 50th reply"
      );

      await sendChatMessage(gSidebarBrowser, "Question 51");
      const { request, respond } = await gMockEngineManager.captureRequest({
        purpose: "chat",
      });

      Assert.stringContains(
        JSON.stringify(
          request.args.findLast(message => message.role === "user")
        ),
        "Question 51",
        "The 51st message is sent to the model"
      );

      respond("Answer 51");
      await waitForTurnComplete(gSidebarBrowser);
    });
  });
});

/**
 * Opens a chat in the sidebar that already has the given number of turns.
 *
 * @param {MozBrowser} sidebarBrowser - The sidebar browser
 * @param {number} turnCount - Completed turns to seed the chat with
 * @returns {ChatConversation} The opened conversation
 */
function openChatWithTurns(sidebarBrowser, turnCount) {
  const conversation = new ChatConversation({ title: "A long chat" });
  conversation.setSystemMessage("Mock system prompt");
  for (let turn = 1; turn <= turnCount; turn++) {
    conversation.addUserMessage(`Question ${turn}`);
    conversation.addAssistantMessage("text", `Answer ${turn}`);
  }
  if (conversation.currentTurnIndex() !== turnCount - 1) {
    throw new Error(`The chat should be seeded with ${turnCount} turns`);
  }
  sidebarBrowser.contentDocument
    .querySelector("ai-window")
    .openConversation(conversation);
  return conversation;
}

/**
 * Types a chat message into the sidebar Smartbar and submits it.
 *
 * @param {MozBrowser} sidebarBrowser - The sidebar browser
 * @param {string} text - The message to send
 */
async function sendChatMessage(sidebarBrowser, text) {
  await typeInSmartbar(sidebarBrowser, text);
  await waitForSmartbarAction(sidebarBrowser, "chat");
  await submitSmartbar(sidebarBrowser);
}

/**
 * Waits for the chat to stop generating.
 *
 * @param {MozBrowser} sidebarBrowser - The sidebar browser
 */
async function waitForTurnComplete(sidebarBrowser) {
  await SpecialPowers.spawn(sidebarBrowser, [], async () => {
    const aiWindow = content.document.querySelector("ai-window");
    const inputCta = aiWindow.shadowRoot.querySelector(
      "#ai-window-smartbar input-cta"
    );
    await ContentTaskUtils.waitForCondition(
      () => inputCta.getAttribute("action") !== "stop",
      "Wait for the turn to finish generating"
    );
  });
}

/**
 * Waits for the chat to show an assistant error.
 *
 * @param {MozBrowser} aichatBrowser - The chat content browser
 * @returns {Promise<string>} The Fluent ID of the error's header
 */
async function waitForAssistantErrorHeader(aichatBrowser) {
  return SpecialPowers.spawn(aichatBrowser, [], async () => {
    const chatContent = content.document.querySelector("ai-chat-content");
    await ContentTaskUtils.waitForMutationCondition(
      chatContent.shadowRoot,
      { childList: true, subtree: true },
      () => chatContent.shadowRoot.querySelector("chat-assistant-error")
    );
    const errorEl = chatContent.shadowRoot.querySelector(
      "chat-assistant-error"
    );
    await errorEl.wrappedJSObject.updateComplete;
    return errorEl.shadowRoot
      .querySelector(".chat-assistant-error__header")
      .getAttribute("data-l10n-id");
  });
}

/**
 * Whether the chat shows an assistant error.
 *
 * @param {MozBrowser} aichatBrowser - The chat content browser
 * @returns {Promise<boolean>}
 */
async function hasAssistantError(aichatBrowser) {
  return SpecialPowers.spawn(aichatBrowser, [], async () => {
    const chatContent = content.document.querySelector("ai-chat-content");
    await chatContent.updateComplete;
    return !!chatContent.shadowRoot.querySelector("chat-assistant-error");
  });
}
