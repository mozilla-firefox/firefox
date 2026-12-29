/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

let win;

add_setup(async function () {
  win = await openSharedAIWindow();
});

describe("Smartbar and starter telemetry", () => {
  describe("without a model reply", () => {
    const mock = useMockEngine();

    it("records a chat_submit event for a smartbar commit", async () => {
      const { browser, chatId } = await openTelemetryPage(win);

      await AIWindowTestUtils.dispatchSmartbarCommit(
        browser,
        "Telemetry prompt",
        "chat"
      );
      await mock.engine.captureRequest({ purpose: "chat" });

      const events = chatEvents(Glean.smartWindow.chatSubmit, chatId);
      Assert.equal(events.length, 1, "One smartbar commit event was recorded");
      Assert.equal(
        events[0].extra.location,
        "fullpage",
        "smartbar commit event includes the location"
      );
    });

    it("records a quick_prompt_clicked event for a default starter", async () => {
      const {
        aiWindow,
        buttons: [button],
      } = await openStartersPage(win);
      const chatId = aiWindow.conversationId;
      Assert.ok(button.textContent.trim(), "Prompt text is available");

      button.click();

      const events = chatEvents(Glean.smartWindow.quickPromptClicked, chatId);
      Assert.equal(events.length, 1, "One prompt selected event was recorded");
      Assert.equal(
        events[0].extra.location,
        "fullpage",
        "prompt selected event includes the location"
      );
      Assert.equal(
        events[0].extra.starter_type,
        "default",
        "prompt selected event includes the starter type"
      );
    });
  });

  describe("with a resume card", () => {
    const mock = useMockEngine();
    const resume = useResumeActivityCard(() => win, { stubToken: false });

    it("records a quick_prompt_clicked event for a resume card", async () => {
      const chatId = resume.aiWindow.conversationId.toString();

      const turnFinished = promiseChatTurnFinished(resume.aiWindow);
      clickResumeCard(resume.resumeCard);
      const { respond } = await mock.engine.captureRequest({ purpose: "chat" });
      respond("Continue your research.");
      await turnFinished;

      const events = chatEvents(Glean.smartWindow.quickPromptClicked, chatId);
      Assert.equal(events.length, 1, "One prompt clicked event was recorded");
      Assert.equal(
        events[0].extra.location,
        "fullpage",
        "Resume card click records location fullpage"
      );
      Assert.equal(
        events[0].extra.starter,
        "true",
        "Resume card click records starter true"
      );
      Assert.equal(
        events[0].extra.starter_type,
        "resume",
        "Resume card click records starter_type resume"
      );
    });
  });

  describe("with memories saved", () => {
    beforeEach(async () => {
      await clearMemories();
      await MemoryStore.addMemory(makeMemory("memory-1", "User is vegan"));
      await MemoryStore.addMemory(makeMemory("memory-2", "User has a cat"));
    });

    afterEach(async () => {
      await clearMemories();
    });

    it("records a memories_toggle event with the memories count", async () => {
      const { aiWindow } = await openTelemetryPage(win);
      const conversation = new ChatConversation({ memoriesToggled: false });
      conversation.addUserMessage("Hello");
      conversation.addAssistantMessage("text", "Hi");
      await ChatStore.updateConversation(conversation);
      const chatId = conversation.id;
      onTestFinished(() => ChatStore.deleteConversationById(chatId));
      aiWindow.openConversation(conversation);
      const toggle = aiWindow.smartbar.querySelector("memories-icon-button");
      await waitForAttribute(
        toggle,
        "show",
        () => toggle.show,
        "The chat's memories toggle is shown"
      );
      await toggle.updateComplete;
      Assert.ok(!toggle.pressed, "The saved chat starts with memories off");
      const saved = TestUtils.topicObserved(
        AIWINDOW_TOPIC.CONVERSATION_SAVED,
        (_subject, id) => id === chatId && aiWindow.memoriesEnabled
      );

      toggle.shadowRoot.querySelector("moz-button").click();
      await saved;

      const events = chatEvents(Glean.smartWindow.memoriesToggle, chatId);
      Assert.equal(events.length, 1, "One memories toggle event was recorded");
      Assert.equal(
        events[0].extra.toggle,
        "true",
        "memories toggle event includes the enabled state"
      );
      Assert.equal(
        events[0].extra.memories,
        "2",
        "memories toggle event includes memories count"
      );
      Assert.equal(
        events[0].extra.location,
        "fullpage",
        "memories toggle event includes the location"
      );
    });
  });

  it("records a quick_prompt_displayed event with the prompt count", async () => {
    const { aiWindow, buttons } = await openStartersPage(win);
    const [event] = chatEvents(
      Glean.smartWindow.quickPromptDisplayed,
      aiWindow.conversationId
    );
    Assert.equal(
      event?.extra.prompts,
      String(buttons.length),
      "quick prompt displayed includes the prompt count"
    );
  });

  describe("with a mocked model", () => {
    const mock = useMockEngine();

    it("records follow-up prompts of a reply that finishes before the chat page loads", async () => {
      const releaseChatPage = holdChatPage();
      const { browser, aiWindow, chatId } = await openTelemetryPage(win);
      const rendered = promiseAssistantMessageRendered(browser);
      const turnFinished = promiseChatTurnFinished(aiWindow);
      await typeInSmartbar(browser, "Hello");
      await submitSmartbar(browser);
      await mock.engine.respondTo({
        purpose: "chat",
        response: ["Here is my response.", "§followup: Follow up question§"],
      });
      await turnFinished;

      releaseChatPage();
      await rendered;

      Assert.deepEqual(
        followUpCounts(chatId),
        ["1"],
        "The follow-up is recorded as displayed once"
      );
    });

    it("records follow-up prompts when the chat page loads during the reply", async () => {
      const releaseChatPage = holdChatPage();
      const { browser, aiWindow, chatId } = await openTelemetryPage(win);
      const rendered = promiseAssistantMessageRendered(browser);
      const { conversation } = aiWindow;
      const replyStarted = Promise.withResolvers();
      const onUpdate = (_event, { role }) => {
        if (role === MESSAGE_ROLE.ASSISTANT) {
          replyStarted.resolve();
        }
      };
      conversation.on("chat-conversation:message-update", onUpdate);
      onTestFinished(() =>
        conversation.off("chat-conversation:message-update", onUpdate)
      );
      const restored = BrowserTestUtils.waitForEvent(
        win,
        AIWINDOW_EVENT.CONVERSATION_RESTORED,
        false,
        ({ detail }) => String(detail.conversationId) === chatId
      );
      const rest = Promise.withResolvers();
      await typeInSmartbar(browser, "Hello");
      await submitSmartbar(browser);
      await mock.engine.respondTo({
        purpose: "chat",
        response: ["Here is my response.", rest.promise],
      });
      await replyStarted.promise;

      releaseChatPage();
      await restored;
      rest.resolve({ text: "§followup: Follow up question§" });
      await rendered;

      Assert.deepEqual(
        followUpCounts(chatId),
        ["1"],
        "The follow-up is recorded as displayed once"
      );
    });

    it("records follow-up prompts as displayed and clicked", async () => {
      const { browser, aiWindow, chatId } = await openTelemetryPage(win);
      const chat = await getAichatBrowser(browser);
      const rendered = promiseAssistantMessageRendered(browser);
      const turnFinished = promiseChatTurnFinished(aiWindow);
      await typeInSmartbar(browser, "Hello");
      await submitSmartbar(browser);

      await mock.engine.respondTo({
        purpose: "chat",
        response: [
          "Here is my response.",
          "§followup: Follow up question 1§",
          "§followup: Follow up question 2§",
          "§followup: Hidden question§",
        ],
      });
      await Promise.all([rendered, turnFinished]);

      const displayed = chatEvents(
        Glean.smartWindow.quickPromptDisplayed,
        chatId
      ).filter(event => event.extra.message_seq > 0);
      Assert.equal(displayed.length, 1, "One set of follow-ups was displayed");
      Assert.equal(
        displayed[0].extra.prompts,
        "2",
        "Only the two visible follow-ups are counted"
      );
      Assert.equal(
        displayed[0].extra.resume_prompts,
        "0",
        "Follow-up displayed event has zero resume prompts"
      );

      await SpecialPowers.spawn(chat, [], async () => {
        const prompts = content.document
          .querySelector("ai-chat-content")
          .shadowRoot.querySelector("smartwindow-prompts");
        await prompts.updateComplete;
        const buttons =
          prompts.shadowRoot.querySelectorAll(".sw-prompt-button");
        Assert.equal(buttons.length, 2, "Two prompts are offered");
        buttons[0].click();
      });
      const { request } = await mock.engine.captureRequest({ purpose: "chat" });

      const [clicked] = chatEvents(
        Glean.smartWindow.quickPromptClicked,
        chatId
      );
      Assert.equal(
        clicked.extra.starter_type,
        "followup",
        "Follow-up clicked event includes the starter type"
      );
      Assert.equal(
        request.args.findLast(message => message.role === "user").content,
        "Follow up question 1",
        "The clicked follow-up is submitted to the model"
      );
    });
  });
});

/**
 * @param {string} chatId
 * @returns {string[]} How many follow-up prompts each display recorded.
 */
function followUpCounts(chatId) {
  return chatEvents(Glean.smartWindow.quickPromptDisplayed, chatId)
    .filter(event => event.extra.message_seq > 0)
    .map(({ extra }) => extra.prompts);
}

/**
 * Keeps chat pages that load from now on as if they were still loading: they
 * miss the messages sent to them and don't report that they are ready.
 *
 * @returns {Function} Lets the chat pages finish loading.
 */
function holdChatPage() {
  const { AIChatContentParent } = ChromeUtils.importESModule(
    "moz-src:///browser/components/aiwindow/ui/actors/AIChatContentParent.sys.mjs"
  );
  const { prototype } = AIChatContentParent;
  const { dispatchMessageToChatContent, receiveMessage } = prototype;
  let isReleased = false;
  // A page replaced while it loads is gone by the release, and the page that
  // replaces it reports for itself.
  let reportLatestReady = null;
  const stubs = [
    sinon
      .stub(prototype, "dispatchMessageToChatContent")
      .callsFake(function (message) {
        if (isReleased) {
          dispatchMessageToChatContent.call(this, message);
        }
      }),
    sinon.stub(prototype, "receiveMessage").callsFake(function (message) {
      if (message.name === "AIChatContent:Ready" && !isReleased) {
        reportLatestReady = () => {
          if (this.manager) {
            receiveMessage.call(this, message);
          }
        };
        return undefined;
      }
      return receiveMessage.call(this, message);
    }),
  ];
  onTestFinished(() => stubs.forEach(stub => stub.restore()));
  return () => {
    isReleased = true;
    reportLatestReady?.();
  };
}
