/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/* import-globals-from ../head.js */
Services.scriptloader.loadSubScript(
  new URL("../head.js", getRootDirectory(gTestPath)).href,
  this
);

const FOLLOW_UPS = ["What do cats eat?", "Why do cats purr?"];

describe("chat follow-up suggestions", () => {
  afterEach(async () => {
    await SpecialPowers.flushPrefEnv();
  });

  it("shows the follow-up prompts after an assistant reply", async () => {
    await SpecialPowers.pushPrefEnv({
      set: [["browser.smartwindow.enabled", true]],
    });

    await BrowserTestUtils.withNewTab("about:aichatcontent", async browser => {
      const labels = await SpecialPowers.spawn(
        browser,
        [FOLLOW_UPS],
        async followUps => {
          await content.customElements.whenDefined("ai-chat-content");
          const chatContent = content.document.querySelector("ai-chat-content");
          const dispatch = detail =>
            chatContent.dispatchEvent(
              new content.CustomEvent("aiChatContentActor:message", {
                detail: Cu.cloneInto(detail, content),
                bubbles: true,
              })
            );

          dispatch({
            role: "user",
            convId: "conv1",
            ordinal: 1,
            content: { body: "Tell me about cats" },
          });
          dispatch({
            role: "assistant",
            convId: "conv1",
            ordinal: 2,
            id: "msg-assist-1",
            content: { body: "Cats are small carnivores." },
            memoriesApplied: [],
            followUpSuggestions: followUps,
          });

          const buttons = await ContentTaskUtils.waitForCondition(() => {
            const found = chatContent.shadowRoot
              .querySelector("smartwindow-prompts")
              ?.shadowRoot?.querySelectorAll(".sw-prompt-button");
            return found?.length && found;
          }, "The follow-up prompts render");
          return Array.from(buttons, button => button.textContent.trim());
        }
      );
      Assert.deepEqual(labels, FOLLOW_UPS, "Each follow-up is a prompt");
    });
  });
});
