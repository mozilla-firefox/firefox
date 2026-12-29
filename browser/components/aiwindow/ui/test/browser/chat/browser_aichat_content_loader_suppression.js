/* Any copyright is dedicated to the Public Domain.
 * http://creativecommons.org/publicdomain/zero/1.0/ */

"use strict";

/**
 * The pending loader (chat-assistant-loader spinner) is only shown while the
 * assistant is generating AND there is nothing else on screen communicating
 * progress. It is suppressed once an action log is processing (its shimmering
 * label conveys progress) and once the assistant reply is streaming (its text
 * is visible). It is hidden entirely when the assistant is not generating.
 */
describe("chat-assistant-loader", () => {
  let browser;

  beforeEach(async () => {
    const tab = await openChatContentTab();
    browser = tab.linkedBrowser;
    await dispatchToChatContent(browser, [
      [
        "message",
        {
          role: "user",
          convId: "c1",
          ordinal: 1,
          content: { body: "What tabs are open?" },
        },
      ],
      ["set-generating", { isGenerating: true }],
    ]);
  });

  it("shows while generating with only the prompt on screen", async () => {
    const { hasLoader, cards } = await getLoaderState(browser);

    Assert.ok(
      hasLoader,
      "Spinner is shown while generating with no action log or reply yet"
    );
    Assert.equal(
      cards.length,
      0,
      "No action log card yet in the waiting state"
    );
  });

  describe("once a tool's action log is processing", () => {
    beforeEach(async () => {
      await dispatchToChatContent(browser, [
        [
          "message",
          {
            role: "tool",
            convId: "c1",
            ordinal: 2,
            content: { tool_call_id: "t1", name: "get_open_tabs", body: [] },
            actionLog: OPEN_TABS_ACTION_LOG,
          },
        ],
      ]);
    });

    it("is suppressed while the action log loads", async () => {
      const { hasLoader, cards } = await getLoaderState(browser);

      Assert.ok(
        !hasLoader,
        "Spinner is suppressed while an action log is processing"
      );
      Assert.ok(cards[0], "Action log card is rendered while processing");
      Assert.ok(
        cards[0].isLoading,
        "Action log card is in the loading (shimmering) state"
      );
    });

    describe("once the reply streams", () => {
      beforeEach(async () => {
        await dispatchToChatContent(browser, [
          [
            "message",
            {
              role: "assistant",
              convId: "c1",
              ordinal: 3,
              id: "a1",
              content: { body: "You have two tabs open." },
              memoriesApplied: [],
            },
          ],
        ]);
      });

      it("stays suppressed and the action log completes", async () => {
        const { hasLoader, cards } = await getLoaderState(browser);

        Assert.ok(
          !hasLoader,
          "Spinner stays suppressed once the reply is streaming"
        );
        Assert.ok(
          !cards[0].isLoading,
          "Action log completes as soon as the reply starts streaming"
        );
      });

      describe("once generation finishes", () => {
        beforeEach(async () => {
          await dispatchToChatContent(browser, [
            ["set-generating", { isGenerating: false }],
          ]);
        });

        it("is hidden", async () => {
          const { hasLoader } = await getLoaderState(browser);

          Assert.ok(!hasLoader, "Spinner is hidden once generation finishes");
        });

        describe("while the auto model is picked for the next prompt", () => {
          beforeEach(async () => {
            await dispatchToChatContent(browser, [
              [
                "message",
                {
                  role: "user",
                  convId: "c1",
                  ordinal: 4,
                  content: { body: "And now?" },
                },
              ],
              ["set-generating", { isGenerating: true }],
            ]);
          });

          it("shows until an action log replaces it", async () => {
            const { hasLoader, cards } = await getLoaderState(browser);

            Assert.ok(hasLoader, "The spinner shows while the model is picked");
            Assert.equal(
              cards.length,
              1,
              "No action log shows while the model is picked"
            );
          });

          describe("once a tool runs", () => {
            beforeEach(async () => {
              await dispatchToChatContent(browser, [
                [
                  "message",
                  {
                    role: "tool",
                    convId: "c1",
                    ordinal: 5,
                    content: {
                      tool_call_id: "t2",
                      name: "get_open_tabs",
                      body: [],
                    },
                    actionLog: {
                      uiType: "action-log",
                      pendingLabel: { l10nId: "action-log-getting-open-tabs" },
                      row: {
                        labelL10nId: "action-log-got-open-tabs",
                        items: [],
                      },
                      modelName: "Model",
                    },
                  },
                ],
              ]);
              // Marks the card so the tests can tell it was kept, not rebuilt.
              await SpecialPowers.spawn(browser, [], () => {
                const card = content.document
                  .querySelector("ai-chat-content")
                  .shadowRoot.querySelectorAll("ai-action-result")[1];
                if (card) {
                  card.wrappedJSObject.isToolCard = true;
                }
              });
            });

            it("is replaced by the tool's action log", async () => {
              const { hasLoader, cards } = await getLoaderState(browser);

              Assert.ok(cards[1], "The tool's action log shows");
              Assert.ok(!hasLoader, "The action log replaces the spinner");
              Assert.equal(
                cards[1]?.labelL10nId,
                "action-log-getting-open-tabs",
                "The action log shows the tool's pending label"
              );
            });

            it("counts the model and the tool as steps once the reply streams", async () => {
              await dispatchToChatContent(browser, [
                [
                  "message",
                  {
                    role: "assistant",
                    convId: "c1",
                    ordinal: 6,
                    id: "a2",
                    content: { body: "Still two tabs." },
                    memoriesApplied: [],
                    modelName: "Model",
                  },
                ],
              ]);

              const { cards } = await getLoaderState(browser);
              const toolCard = cards.find(card => card.isToolCard);
              Assert.equal(
                cards.length,
                2,
                "The model step joins the tool's log"
              );
              Assert.ok(toolCard, "The tool's action log is kept");
              Assert.ok(!toolCard?.isLoading, "The action log completes");
              Assert.deepEqual(
                toolCard?.labelL10nArgs,
                { count: 2 },
                "The model and the tool are counted as steps"
              );
            });
          });
        });
      });
    });
  });
});

describe("chat-assistant-loader under reduced motion", () => {
  const page = useAIWindowPerTest({
    engine: true,
    prefs: [["ui.prefersReducedMotion", 0]],
  });

  it("stops spinning while a response is pending", async () => {
    await typeInSmartbar(page.browser, "hello");
    await submitSmartbar(page.browser);
    const aichatBrowser = await getAichatBrowser(page.browser);

    await spawnBounded(
      aichatBrowser,
      [],
      async () => {
        const chatRoot =
          content.document.querySelector("ai-chat-content").shadowRoot;
        await ContentTaskUtils.waitForMutationCondition(
          chatRoot,
          { childList: true, subtree: true },
          () => chatRoot.querySelector("chat-assistant-loader")
        );
        const loaderRoot = chatRoot.querySelector(
          "chat-assistant-loader"
        ).shadowRoot;
        await ContentTaskUtils.waitForMutationCondition(
          loaderRoot,
          { childList: true, subtree: true },
          () => loaderRoot.querySelector(".chat-assistant-loader__spinner")
        );
        Assert.equal(
          loaderRoot
            .querySelector(".chat-assistant-loader__spinner")
            .getAnimations().length,
          1,
          "Spinner animates while the response is pending"
        );
      },
      "the spinner to animate"
    );

    await SpecialPowers.pushPrefEnv({ set: [["ui.prefersReducedMotion", 1]] });
    onTestFinished(() => SpecialPowers.popPrefEnv());

    await spawnBounded(
      aichatBrowser,
      [],
      async () => {
        const spinner = content.document
          .querySelector("ai-chat-content")
          .shadowRoot.querySelector("chat-assistant-loader")
          .shadowRoot.querySelector(".chat-assistant-loader__spinner");
        // An animation canceled before its first frame sends no animationcancel
        // event, but still rejects this promise.
        await spinner.getAnimations()[0]?.finished.catch(() => {});
        Assert.deepEqual(
          spinner.getAnimations(),
          [],
          "Spinner stops animating with reduced motion"
        );
      },
      "the spinner to stop animating"
    );
  });
});

/**
 * Reads whether the chat shows its pending loader, and the state of each
 * action log card.
 *
 * @param {MozBrowser} browser - Browser showing about:aichatcontent
 * @returns {Promise<{hasLoader: boolean, cards: Array<{isLoading: boolean,
 *   isToolCard: boolean, labelL10nId: ?string, labelL10nArgs: ?object}>}>}
 */
async function getLoaderState(browser) {
  return SpecialPowers.spawn(browser, [], () => {
    const root = content.document.querySelector("ai-chat-content").shadowRoot;
    return {
      hasLoader: !!root.querySelector("chat-assistant-loader"),
      cards: Array.from(root.querySelectorAll("ai-action-result"), card => ({
        isLoading: card.hasAttribute("is-loading"),
        isToolCard: !!card.wrappedJSObject.isToolCard,
        labelL10nId: card.wrappedJSObject.labelL10nId ?? null,
        labelL10nArgs: card.wrappedJSObject.labelL10nArgs
          ? JSON.parse(JSON.stringify(card.wrappedJSObject.labelL10nArgs))
          : null,
      })),
    };
  });
}
