/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

/**
 * Tests for how inline @mentions in the Smartbar editor reach the context we
 * prompt the model with: what getAllMentions reports after inserting,
 * selecting and deleting a mention, and what the prompt builder and the model
 * request end up receiving.
 */

"use strict";

let win;

add_setup(async function () {
  await stubMentionSearch();
  win = await openSharedAIWindow();
});

describe("Smartbar inline mention context", () => {
  let aiWindow;
  let browser;

  beforeEach(async () => {
    aiWindow = await openOnlySmartbarTab(win);
    browser = win.gBrowser.selectedBrowser;
  });

  describe("getAllMentions", () => {
    it("returns an inserted inline mention", async () => {
      await insertInlineMention(browser);

      const mentions = await getEditorInlineMentions(browser);

      Assert.equal(
        mentions.length,
        1,
        "getAllMentions should return one mention"
      );
      Assert.equal(
        mentions[0].id,
        "https://example.com/1",
        "Mention id should match the selected tab URL"
      );
    });

    it("excludes a deleted inline mention", async () => {
      await insertInlineMention(browser);

      // Once for the trailing space, once for the atomic mention node.
      await BrowserTestUtils.synthesizeKey("KEY_Backspace", {}, browser);
      await BrowserTestUtils.synthesizeKey("KEY_Backspace", {}, browser);

      Assert.equal(
        (await getEditorInlineMentions(browser)).length,
        0,
        "getAllMentions should return empty after deleting the inline mention"
      );
    });
  });

  // select() must cover a mention chip at the end of the input, even without
  // the trailing space that @-typing normally inserts. Regression test for the
  // selection walk skipping leaf/atom nodes.
  it("selects a trailing inline mention with select()", async () => {
    const result = await SpecialPowers.spawn(browser, [], async () => {
      const editor = content.document
        .querySelector("ai-window")
        .smartbar.querySelector("moz-multiline-editor");
      editor.value = "hello";
      editor.insertMention({ type: "default", id: "1", label: "World" }, 5);

      editor.select();

      const mention = editor.getAllMentions()[0];
      const sel = editor.view.state.selection;
      return {
        mentionPos: mention.pos,
        from: sel.from,
        to: sel.to,
        coversChip: sel.from <= mention.pos && sel.to >= mention.pos + 1,
      };
    });

    Assert.ok(
      result.coversChip,
      `select() should cover a trailing mention chip (from=${result.from}, ` +
        `to=${result.to}, mentionPos=${result.mentionPos})`
    );
  });

  describe("when submitted", () => {
    let sb;
    let mockEngineManager;

    beforeEach(async () => {
      sb = sinon.createSandbox();
      mockEngineManager = new MockEngineManager();
      await insertInlineMention(browser);
      await typeInSmartbar(browser, " please summarize");
    });

    afterEach(async () => {
      await mockEngineManager?.cleanupMocks();
      mockEngineManager = null;
      sb?.restore();
      sb = null;
    });

    // Inline @mention must reach the prompt builder as part of
    // `contextMentions`.
    it("passes the mention to the prompt builder", async () => {
      const injectSpy = sb.spy(
        ChatConversation.prototype,
        "injectRealTimeContext"
      );

      await submitSmartbar(browser);
      // Ensure the prompt builder has run.
      await mockEngineManager.respondTo({ purpose: "chat", response: "ok" });

      const { contextMentions } = injectSpy.firstCall.args[0].content;
      Assert.equal(
        contextMentions.length,
        1,
        "Inline @mention should be included in contextMentions"
      );
      Assert.equal(
        contextMentions[0].url,
        "https://example.com/1",
        "Mention URL should match the @mentioned tab"
      );
    });

    // Inline @mention must be resolved to URLs before they are passed to the
    // model.
    it("passes the mention to the model as its URL token", async () => {
      await submitSmartbar(browser);

      const { request } = await mockEngineManager.captureRequest({
        purpose: "chat",
      });
      const requestText = JSON.stringify(request);
      Assert.ok(
        !requestText.includes("mention:?"),
        "The mention markdown should not reach the model"
      );
      const urlToken = aiWindow.conversation.urlToToken.get(
        "https://example.com/1"
      );
      Assert.ok(
        requestText.includes(urlToken),
        `The @mentioned URL should reach the model as its token: ${urlToken})`
      );
    });
  });
});

/**
 * Returns the inline @mentions in the Smartbar editor.
 *
 * @param {MozBrowser} browser
 * @returns {Promise<Array<{type: string, id: string, label: string}>>}
 */
function getEditorInlineMentions(browser) {
  return SpecialPowers.spawn(browser, [], () =>
    content.document
      .querySelector("ai-window")
      .smartbar.querySelector("moz-multiline-editor")
      .getAllMentions()
  );
}
