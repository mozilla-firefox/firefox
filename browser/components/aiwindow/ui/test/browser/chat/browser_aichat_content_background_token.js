/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

let win;

add_setup(async function () {
  win = await openSharedAIWindow();
});

/**
 * The chat content document uses --ai-background-color as its background so a
 * blur effect masks content overflow at the edges of ai-chat-content. The
 * token propagates from the theme manifest into the chat content document and
 * cascades down to <ai-chat-content>, and has the same value as the Smart
 * Window's background color, --lwt-accent-color.
 */
describe("--ai-background-color in the chat content", () => {
  let aichatBrowser;

  beforeEach(async () => {
    await openOnlyAIWindowTab(win);
    aichatBrowser = await getAichatBrowser(win.gBrowser.selectedBrowser);
    await SpecialPowers.spawn(aichatBrowser, [], async () => {
      await ContentTaskUtils.waitForCondition(
        () =>
          content.window
            .getComputedStyle(content.document.documentElement)
            .getPropertyValue("--ai-background-color") !== "",
        "Wait for --ai-background-color to be set on the root element"
      );
    });
  });

  it("matches the Smart Window's --lwt-accent-color", async () => {
    // --lwt-accent-color gets the ai window background color from the manifest
    const lwtAccentColor = win
      .getComputedStyle(win.document.documentElement)
      .getPropertyValue("--lwt-accent-color");

    await SpecialPowers.spawn(aichatBrowser, [lwtAccentColor], expected => {
      const bgColor = content.window
        .getComputedStyle(content.document.documentElement)
        .getPropertyValue("--ai-background-color");
      // --ai-background-color comes from theme.properties as a hex code
      // string while --lwt-accent-color is normalized to rgb(...) by the
      // theme consumer, so both go through computed style before comparing.
      const normalizeColor = cssColor => {
        const probe = content.document.createElement("div");
        probe.style.color = cssColor;
        content.document.body.appendChild(probe);
        const computed = content.window.getComputedStyle(probe).color;
        probe.remove();
        return computed;
      };

      Assert.ok(
        bgColor,
        `--ai-background-color should be set on the root element (got "${bgColor}")`
      );
      Assert.equal(
        normalizeColor(bgColor),
        normalizeColor(expected),
        `--ai-background-color should be the same as --lwt-accent-color`
      );
    });
  });

  it("cascades to ai-chat-content", async () => {
    await SpecialPowers.spawn(aichatBrowser, [], async () => {
      const chatContent = await ContentTaskUtils.waitForCondition(
        () => content.document.querySelector("ai-chat-content"),
        "Wait for ai-chat-content element"
      );

      Assert.ok(chatContent, "ai-chat-content should exist");
      Assert.equal(
        content.window
          .getComputedStyle(chatContent)
          .getPropertyValue("--ai-background-color"),
        content.window
          .getComputedStyle(content.document.documentElement)
          .getPropertyValue("--ai-background-color"),
        "--ai-background-color should cascade to ai-chat-content"
      );
    });
  });
});
