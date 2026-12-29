/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

let win;

add_setup(async function () {
  win = await openSharedAIWindow();
});

describe("Smartbar and starter telemetry", () => {
  const sandbox = useSandbox();

  describe("without a model reply", () => {
    useMockEngine();

    it("records a chat_submit event for a smartbar commit", async () => {
      const { browser, chatId } = await openTelemetryPage(win);

      await dispatchSmartbarCommit(browser, "Telemetry prompt", "chat");

      const events = await waitForChatEvents(
        Glean.smartWindow.chatSubmit,
        chatId
      );
      Assert.equal(events.length, 1, "One smartbar commit event was recorded");
      Assert.equal(
        events[0].extra.location,
        "fullpage",
        "smartbar commit event includes the location"
      );
    });

    it("records a quick_prompt_clicked event for a default starter", async () => {
      const { browser, chatId } = await openTelemetryPage(win);
      const [button] = await TestUtils.waitForCondition(async () => {
        const buttons = await getPromptButtons(browser);
        return buttons.length && buttons;
      }, "Wait for prompts to render");
      Assert.ok(button.textContent.trim(), "Prompt text is available");

      button.click();

      const events = await waitForChatEvents(
        Glean.smartWindow.quickPromptClicked,
        chatId
      );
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
    let fetchWithHistory;

    // The resume card's stubs replace AuthProvider.getToken, which a
    // MockEngineManager stubs too.
    beforeEach(() => {
      fetchWithHistory = sandbox.stub(Chat, "fetchWithHistory").resolves();
      sandbox.stub(openAIEngine, "build").resolves({});
    });

    const resume = useResumeActivityCard(() => win);

    it("records a quick_prompt_clicked event for a resume card", async () => {
      const chatId = resume.aiWindow.conversationId.toString();

      clickResumeCard(resume.resumeCard);

      const events = await waitForChatEvents(
        Glean.smartWindow.quickPromptClicked,
        chatId
      );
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
      await TestUtils.waitForCondition(
        () => fetchWithHistory.calledOnce,
        "Should generate a response for the resume-activity conversation"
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
      const { browser, chatId } = await openTelemetryPage(win);

      await dispatchMemoriesToggle(browser, true);

      const events = await waitForChatEvents(
        Glean.smartWindow.memoriesToggle,
        chatId
      );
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
    const { browser, chatId } = await openTelemetryPage(win);

    const buttons = await TestUtils.waitForCondition(async () => {
      const found = await getPromptButtons(browser);
      return found.length && found;
    }, "Wait for prompts to render");

    const event = await TestUtils.waitForCondition(
      () => chatEvents(Glean.smartWindow.quickPromptDisplayed, chatId).at(-1),
      "Wait for the quick_prompt_displayed event"
    );
    Assert.equal(
      event.extra.prompts,
      String(buttons.length),
      "quick prompt displayed includes the prompt count"
    );
  });

  describe("with a mocked model", () => {
    const mock = useMockEngine();

    it("records follow-up prompts as displayed and clicked", async () => {
      const { browser, aiWindow, chatId } = await openTelemetryPage(win);
      await dispatchSmartbarCommit(browser, "Hello", "chat");
      await mock.engine.respondTo({
        purpose: "chat",
        response: [
          "Here is my response.",
          "§followup: Follow up question 1§",
          "§followup: Follow up question 2§",
        ],
      });
      const displayed = await TestUtils.waitForCondition(
        () =>
          chatEvents(Glean.smartWindow.quickPromptDisplayed, chatId).find(
            event => event.extra.message_seq > 0
          ),
        "Wait for follow-up displayed event"
      );
      Assert.equal(
        displayed.extra.prompts,
        "2",
        "Follow-up displayed event includes the final prompt count"
      );
      Assert.equal(
        displayed.extra.resume_prompts,
        "0",
        "Follow-up displayed event has zero resume prompts"
      );

      aiWindow.onQuickPromptClicked("Follow up question 1", false);

      const [clicked] = await waitForChatEvents(
        Glean.smartWindow.quickPromptClicked,
        chatId
      );
      Assert.equal(
        clicked.extra.starter_type,
        "followup",
        "Follow-up clicked event includes the starter type"
      );
      await TestUtils.waitForCondition(
        () => mock.engine.engines.get("chat").runRequests.size,
        "Follow-up click should submit a new request"
      );
    });
  });
});

/**
 * Turns the page's memories toggle on or off.
 *
 * @param {MozBrowser} browser
 * @param {boolean} pressed
 */
async function dispatchMemoriesToggle(browser, pressed) {
  const doc = browser.contentDocument;
  const aiWindow = await waitForChange(
    doc,
    () => doc.querySelector("ai-window"),
    "Wait for the ai-window element"
  );
  const smartbar = await TestUtils.waitForCondition(
    () => aiWindow.smartbar,
    "Wait for Smartbar to be rendered"
  );

  smartbar.dispatchEvent(
    new browser.contentWindow.CustomEvent(
      "aiwindow-memories-toggle:on-change",
      {
        detail: { pressed },
        bubbles: true,
        composed: true,
      }
    )
  );
}
