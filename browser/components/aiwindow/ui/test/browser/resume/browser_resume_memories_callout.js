/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

const PREF_HAS_SEEN_MEMORIES = "browser.smartwindow.memories.hasSeenMemories";

function emitAssistantReplyWithMemories(conversation, submitType) {
  conversation.lastSubmitType = submitType;
  const memories = [{ id: "memory-1", memory_summary: "User is vegan" }];
  conversation.addAssistantMessage(
    "text",
    "Hi",
    new AssistantRoleOpts(null, null, null, true, null, memories, [])
  );
  conversation.emit(
    "chat-conversation:message-update",
    conversation.messages.at(-1)
  );
}

describe("memories applied callout", () => {
  let conversation;

  const page = useSharedAIWindow();
  // After the previous test's tab is gone: delivering its reply again once its
  // chat loads would set the pref.
  usePrefs([[PREF_HAS_SEEN_MEMORIES, false]]);

  beforeEach(async () => {
    const { browser } = page;
    const aiWindow = browser.contentDocument.querySelector("ai-window");

    conversation = new ChatConversation({});
    conversation.addUserMessage("Pick up where I left off");
    aiWindow.openConversation(conversation);

    const chatBrowser = await getAichatBrowser(browser);
    await SpecialPowers.spawn(chatBrowser, [], async () => {
      // Dispatched messages are only delivered once ai-chat-content exists.
      await ContentTaskUtils.waitForMutationCondition(
        content.document,
        { childList: true, subtree: true },
        () => content.document.querySelector("ai-chat-content")
      );
    });
  });

  it("shows on the first reply that applies memories", async () => {
    const calloutShown = TestUtils.waitForPrefChange(
      PREF_HAS_SEEN_MEMORIES,
      Boolean
    );
    emitAssistantReplyWithMemories(conversation, "enter");

    Assert.ok(
      await calloutShown,
      "A reply with memories shows the callout and consumes the pref"
    );
  });

  it("skips a resume reply and shows on the next reply", async () => {
    emitAssistantReplyWithMemories(conversation, "resume");
    Assert.ok(
      !Services.prefs.getBoolPref(PREF_HAS_SEEN_MEMORIES),
      "A resume reply with memories does not show or consume the callout"
    );

    conversation.addUserMessage("Tell me more");
    const calloutShown = TestUtils.waitForPrefChange(
      PREF_HAS_SEEN_MEMORIES,
      Boolean
    );
    emitAssistantReplyWithMemories(conversation, "follow-up");

    Assert.ok(
      await calloutShown,
      "The next reply with memories shows the callout and consumes the pref"
    );
  });
});
